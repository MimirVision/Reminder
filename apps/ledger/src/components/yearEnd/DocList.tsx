// One client's year-end documentation as a checklist: grouped by area of the balance sheet, ticked as it comes in,
// with who provides each item (the client, or you), its account and a note. A list starts from the standard list for
// the client's profile, from last year's list, from another client's, or from a list you paste in, such as the answer
// from Tripletex's assistant. Ledger only reads what you paste: nothing is sent anywhere.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeftRight, BellRing, CalendarClock, Check, ChevronRight, ClipboardCopy, ClipboardPaste, Copy, FileUp, History, ListPlus, Mail, Pencil, Plus, Scale, Sparkles, Trash2, Users } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays, isISODate, type ISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { cellText } from '../../lib/importTasks';
import { readSheet } from '../../lib/sheet';
import { isOpen, type Client } from '../../lib/types';
import {
  addDocs, assistantPrompt, carryOver, DOC_GROUPS, docKey, docsDue, docsSummary, followUpTitle, fromClient, groupDocs, guessGroup, lastAsked, matchDocs, MAX_DOCS, newDoc, OTHER_GROUP,
  parseDocList, promptToKeep, replaceDocs, seasonDocItems, standardDocs, uid, type DocFrom, type DocItem, type DocMatch, type DocsDue, type ParsedDoc,
} from '../../lib/yearEndDocs';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Input, Segmented, Textarea } from '../../ui/field';
import { Dialog, Menu, MenuItem, MenuSeparator } from '../../ui/overlay';
import { useToast } from '../../ui/toast';
import { useUI } from '../ui-state';
import { Bar } from './bits';
import { TbStrip, TrialBalanceDialog } from './TrialBalance';
import type { Season } from './useSeason';

export const WHO_LABEL: Record<DocFrom, string> = { client: 'Client', me: 'You' };
/** Without a deadline to go by: an item asked about this many days ago is shown as late. */
const DOCS_LATE = 14;

/**
 * The follow-up task for a client's documents: due on the deadline, so it reminds you like any other task (a
 * notification on the day, the morning summary, My Tasks), and done by itself once everything has come in.
 */
export function useFollowUp(season: Season) {
  const { snap, run, patchOccurrence } = useStore();
  const taskOf = useCallback((client: Client) => {
    const id = season.current(client).docsTaskId;
    return id ? snap.occurrences.find((o) => o.id === id) ?? null : null;
  }, [season, snap.occurrences]);

  /** An open follow-up task due on `due`: the one there is, moved, or a new one. */
  const schedule = useCallback(async (client: Client, due: ISODate, missing: DocItem[]) => {
    const description = [
      `Årsoppgjør ${season.year}: what ${client.name} is to send by ${formatDate(due)}.`, '',
      ...missing.map((d) => `• ${d.text}`), '', 'Done by itself once everything has come in.',
    ].join('\n').slice(0, 9000);
    const task = taskOf(client);
    if (task && isOpen(task.status)) {
      if (task.dueDate === due && task.description === description) return true;
      return patchOccurrence(task.id, { dueDate: due, description });
    }
    const created = await run((r) => r.createOccurrence({
      clientId: client.id, scheduleId: null, title: followUpTitle(client.name), description, taskType: 'follow_up',
      periodKey: null, periodStart: null, periodEnd: null, dueDate: due, scheduledDueDate: null, status: 'todo', priority: 'normal', tags: ['documents'],
    }));
    return !!created && season.update(client, (d) => ({ ...d, docsTaskId: created.id }));
  }, [season, taskOf, run, patchOccurrence]);

  /** Marks the follow-up task done: everything is in. */
  const close = useCallback((client: Client) => {
    const task = taskOf(client);
    if (task && isOpen(task.status)) void patchOccurrence(task.id, { status: 'done' }, `Everything is in from ${client.name}. Its follow-up task is done.`);
  }, [taskOf, patchOccurrence]);

  return { taskOf, schedule, close };
}

/** Changes a client's list. A list made before (among the client's documents) moves into the season on the first change. */
export function useDocWriter(season: Season) {
  const { run } = useStore();
  const follow = useFollowUp(season);
  return useCallback(async (client: Client, fn: (items: DocItem[]) => DocItem[]) => {
    const legacy = season.current(client).docIds;
    let after: DocItem[] = [];
    const ok = await season.update(client, (d) => {
      after = fn(seasonDocItems(d, client.documents)).slice(0, MAX_DOCS);
      return { ...d, docs: after, docIds: [] };
    });
    if (ok && legacy.length && (client.documents ?? []).some((x) => legacy.includes(x.id))) {
      await run((r) => r.updateClient(client.id, { documents: (client.documents ?? []).filter((x) => !legacy.includes(x.id)) }), { quiet: true });
    }
    // The last thing the client was to send has come in: nothing to follow up any more.
    const own = fromClient(after);
    if (ok && own.length && own.every((d) => d.done)) follow.close(client);
    return ok;
  }, [season, run, follow]);
}

/** The ready-made lists for a client: the standard one for its profile, and last year's. */
export function useListSources(season: Season, client: Client) {
  const data = season.current(client);
  const standard = useMemo(() => standardDocs(data.profile, season.year).map((t) => newDoc(uid(), t)), [data.profile, season.year]);
  const prev = season.read(client, season.year - 1);
  const lastYear = useMemo(() => (prev?.docs.length ? carryOver(prev.docs, season.year - 1, season.year, uid) : []), [prev, season.year]);
  return { standard, lastYear };
}

/** The status line for an item: in, not needed, asked (and reminded), or not asked yet. */
export function DocStatus({ d, today, late, className }: { d: DocItem; today: ISODate; late?: boolean; className?: string }) {
  let text: ReactNode = null, tone = 'text-ink-3', title: string | undefined;
  if (d.na) text = 'not needed';
  else if (d.done) { text = d.doneOn ? `${d.from === 'client' ? 'in' : 'done'} ${formatDate(d.doneOn)}` : d.from === 'client' ? 'in' : 'done'; tone = 'text-ok'; }
  else if (d.from === 'client' && d.requestedOn) {
    const since = diffDays(today, lastAsked(d)!);
    text = `${d.remindedOn ? 'reminded' : 'asked'} ${formatDate(lastAsked(d)!)}`;
    title = `Asked ${formatDate(d.requestedOn)}${d.remindedOn ? `, reminded ${formatDate(d.remindedOn)}` : ''} · ${diffDays(today, d.requestedOn)} days waiting`;
    if (late ?? since >= DOCS_LATE) tone = 'text-warn';
  } else if (d.from === 'client') text = 'not asked';
  return text ? <span className={cn('num shrink-0 text-[11.5px]', tone, className)} title={title}>{text}</span> : null;
}

export function TickBox({ checked, disabled, label, onClick }: { checked: boolean; disabled?: boolean; label: string; onClick: () => void }) {
  return (
    <button role="checkbox" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onClick}
      className={cn('mt-px flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors disabled:opacity-40',
        checked ? 'border-ok bg-ok text-white' : 'border-line-strong hover:border-ok')}>
      {checked && <Check className="size-3" strokeWidth={3} />}
    </button>
  );
}

export function AccountChip({ account, className }: { account: string | null; className?: string }) {
  return account
    ? <span className={cn('num inline-flex h-[18px] shrink-0 items-center rounded-[4px] bg-sunken px-1.5 text-[10.5px] font-medium text-ink-2', className)} title={`Konto ${account}`}>{account}</span>
    : null;
}

function WhoToggle({ from, onChange, disabled }: { from: DocFrom; onChange?: (f: DocFrom) => void; disabled?: boolean }) {
  const next: DocFrom = from === 'client' ? 'me' : 'client';
  return (
    <button disabled={disabled || !onChange} onClick={() => onChange?.(next)} title={onChange ? `Provided by ${from === 'client' ? 'the client' : 'you'}. Click for ${from === 'client' ? 'you' : 'the client'}.` : undefined}
      aria-label={`Provided by ${from === 'client' ? 'the client' : 'you'}`}
      className={cn('inline-flex h-[18px] shrink-0 items-center rounded-full px-1.5 text-[10.5px] font-medium transition-colors',
        from === 'client' ? 'bg-info-soft text-info' : 'bg-sunken text-ink-2', onChange && !disabled && 'hover:ring-1 hover:ring-line-strong')}>
      {WHO_LABEL[from]}
    </button>
  );
}

/** Gives a client's documents a deadline by hand; the follow-up task moves to it (or is added, when follow-ups are on). */
export function useSetDeadline(season: Season) {
  const follow = useFollowUp(season);
  return useCallback(async (client: Client, due: ISODate, items: DocItem[]) => {
    const ok = await season.update(client, (d) => ({ ...d, docsDueBy: due }));
    const missing = fromClient(items).filter((d) => !d.done);
    const task = follow.taskOf(client);
    if (ok && missing.length && (season.settings.followUp || (task && isOpen(task.status)))) await follow.schedule(client, due, missing);
    return ok;
  }, [season, follow]);
}

/** "Due 15 Jan · in 30 days", or how late it is, with the follow-up task and a way to give another date. */
function DocDeadline({ season, client, due, items }: { season: Season; client: Client; due: DocsDue | null; items: DocItem[] }) {
  const { today } = useStore();
  const ui = useUI();
  const toast = useToast();
  const follow = useFollowUp(season);
  const setDeadline = useSetDeadline(season);
  const [draft, setDraft] = useState<string | null>(null);
  const task = follow.taskOf(client);
  const reminder = task && isOpen(task.status) ? task : null;
  if (!fromClient(items).some((d) => !d.done)) return null;
  const save = () => {
    if (!draft || !isISODate(draft)) return;
    setDraft(null);
    void setDeadline(client, draft, items).then((ok) => ok && toast.show(`${client.name}: documents due ${formatDate(draft)}`));
  };
  const text = !due ? 'No deadline yet'
    : due.overdue ? `${-due.daysLeft} day${due.daysLeft === -1 ? '' : 's'} past the deadline (${formatDate(due.date)})`
      : due.daysLeft === 0 ? `Due today (${formatDate(due.date)})` : `Due ${formatDate(due.date)} · in ${due.daysLeft} day${due.daysLeft === 1 ? '' : 's'}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px]" role="group" aria-label="Deadline for the documents">
      <span className={cn('inline-flex items-center gap-1.5 font-medium', !due ? 'text-ink-3' : due.overdue ? 'text-danger' : due.daysLeft <= 3 ? 'text-warn' : 'text-ink-2')}>
        <CalendarClock className="size-3.5" />{text}
      </span>
      {due && !due.given && <span className="text-ink-3">{season.settings.docsDays} days after you asked</span>}
      {reminder && (
        <button onClick={() => ui.openTask(reminder.id)} className="inline-flex items-center gap-1 text-ink-3 hover:text-accent" title="The follow-up task reminds you on this day, and is done by itself once everything is in">
          <BellRing className="size-3.5" /> Reminder {reminder.dueDate === today ? 'today' : formatDate(reminder.dueDate)}
        </button>
      )}
      {draft === null ? (
        <button onClick={() => setDraft(due?.date ?? today)} className="font-medium text-accent hover:underline">{due ? 'Change' : 'Set a deadline'}</button>
      ) : (
        <span className="flex items-center gap-1.5">
          <Input type="date" aria-label="Deadline" value={draft} min={today} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); } }} className="num h-7 w-36" autoFocus />
          <Button size="sm" variant="primary" onClick={save} disabled={!isISODate(draft)}>Save</Button>
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
        </span>
      )}
    </div>
  );
}

/** One client's list: the progress, the items by area, and ways to add to it. */
export function DocChecklist({ season, client, items, onAsk, onImport }: {
  season: Season; client: Client; items: DocItem[]; onAsk?: () => void; onImport: (tab?: ImportTab) => void;
}) {
  const { today } = useStore();
  const toast = useToast();
  const write = useDocWriter(season);
  const { standard, lastYear } = useListSources(season, client);
  const [show, setShow] = useState<'all' | 'open'>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const tbDialog = <TrialBalanceDialog season={season} client={client} items={items} open={checking} onOpenChange={setChecking} />;
  const sum = docsSummary(items, today);
  const due = docsDue(items, season.current(client).docsDueBy, today, season.year, season.settings.docsDays);

  const patch = (id: string, p: Partial<DocItem>) => write(client, (list) => list.map((d) => (d.id === id ? { ...d, ...p } : d)));
  const toggle = (d: DocItem) => void patch(d.id, d.done ? { done: false, doneOn: null } : { done: true, doneOn: today, na: false });
  const remove = (d: DocItem) => {
    const before = items;
    void write(client, (list) => list.filter((x) => x.id !== d.id)).then((ok) => ok && toast.show(`Removed: ${d.text}`, { undo: () => { void write(client, () => before); } }));
  };
  const addFrom = (incoming: DocItem[], what: string) => {
    const { added } = addDocs(items, incoming);
    if (!added) { toast.show(`Everything on ${what} is already on the list`); return; }
    void write(client, (list) => addDocs(list, incoming).list).then((ok) => ok && toast.show(`Added ${added} document${added === 1 ? '' : 's'} from ${what}`));
  };
  const newFrom = (list: DocItem[]) => addDocs(items, list).added;

  if (!items.length) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong px-4 py-4">
        <p className="text-[13px] font-medium">No document list yet</p>
        <p className="mt-0.5 text-[12.5px] text-ink-3">Ask Tripletex’s assistant what to ask {client.name} for and paste its answer, or start from a list. Tick each document off as it comes in; nothing is asked for until you send the email.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => onImport('paste')}><Sparkles /> From Tripletex’s assistant…</Button>
          {lastYear.length > 0 && <Button size="sm" onClick={() => addFrom(lastYear, 'last year’s list')}><History /> Last year’s list ({lastYear.length})</Button>}
          <Button size="sm" onClick={() => addFrom(standard, 'the standard list')}><ListPlus /> Standard list ({standard.length})</Button>
          <Button size="sm" variant="ghost" onClick={() => setChecking(true)}><Scale /> From the saldobalanse…</Button>
          <Button size="sm" variant="ghost" onClick={() => onImport('client')}><Users /> Copy from a client…</Button>
        </div>
        {tbDialog}
      </div>
    );
  }

  const shown = show === 'open' ? items.filter((d) => !d.done && !d.na) : items;
  const groups = groupDocs(shown);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[180px] flex-1">
          <p className="text-[12.5px] text-ink-2"><span className="num font-semibold text-ink">{sum.done}</span> of <span className="num">{sum.total}</span> in place
            {sum.client.total > 0 && <span className="text-ink-3"> · from the client <span className="num">{sum.client.done}/{sum.client.total}</span></span>}
            {sum.mine.total > 0 && <span className="text-ink-3"> · yours <span className="num">{sum.mine.done}/{sum.mine.total}</span></span>}
          </p>
          <Bar done={sum.done} total={sum.total} className="mt-1.5 max-w-xs" />
        </div>
        <Segmented label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All' }, { value: 'open', label: `Open (${sum.open})` }]} />
        <Menu align="end" label="Add documents" trigger={<Button size="sm"><Plus /> Add</Button>}>
          <MenuItem onSelect={() => addFrom(standard, 'the standard list')} disabled={!newFrom(standard)}><ListPlus /> From the standard list{newFrom(standard) ? ` (${newFrom(standard)} new)` : ''}</MenuItem>
          {lastYear.length > 0 && <MenuItem onSelect={() => addFrom(lastYear, 'last year’s list')} disabled={!newFrom(lastYear)}><History /> From last year’s list{newFrom(lastYear) ? ` (${newFrom(lastYear)} new)` : ''}</MenuItem>}
          <MenuSeparator />
          <MenuItem onSelect={() => onImport('paste')}><Sparkles /> From Tripletex’s assistant or a pasted list…</MenuItem>
          <MenuItem onSelect={() => onImport('client')}><Users /> Copy from another client…</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={() => setChecking(true)}><Scale /> Check against the saldobalanse…</MenuItem>
        </Menu>
        {onAsk && sum.client.total > sum.client.done && (
          <Button size="sm" variant={sum.client.notAsked ? 'primary' : 'secondary'} onClick={onAsk}><Mail /> {sum.client.notAsked ? 'Ask by email' : 'Remind by email'}</Button>
        )}
      </div>

      <DocDeadline season={season} client={client} due={due} items={items} />
      <TbStrip season={season} client={client} items={items} onOpen={() => setChecking(true)} />
      {tbDialog}

      {groups.length ? groups.map((g) => {
        const live = g.items.filter((d) => !d.na);
        return (
          <section key={g.group} aria-label={g.group}>
            <div className="mb-0.5 flex items-center gap-2 border-b border-line/70 pb-1">
              <h4 className="text-[12px] font-semibold text-ink-2">{g.group}</h4>
              <span className="num text-[11px] text-ink-3">{live.filter((d) => d.done).length}/{live.length}</span>
              <Bar done={live.filter((d) => d.done).length} total={live.length} className="ml-auto w-14" />
            </div>
            <ul className="flex flex-col">
              {g.items.map((d) => (
                <li key={d.id} className="group">
                  <div className="flex items-start gap-2.5 py-1.5">
                    <TickBox checked={d.done} disabled={d.na} label={`${d.done ? 'Mark as not in' : 'Mark as in'}: ${d.text}`} onClick={() => toggle(d)} />
                    <AccountChip account={d.account} className="mt-px" />
                    <button onClick={() => setEditing(editing === d.id ? null : d.id)} aria-expanded={editing === d.id} className="min-w-0 flex-1 text-left">
                      <span className={cn('text-[12.5px] [overflow-wrap:anywhere]', (d.done || d.na) && 'text-ink-3', d.na && 'line-through')}>{d.text}</span>
                      {d.note && <span className="block text-[11.5px] text-ink-3 [overflow-wrap:anywhere]">{d.note}</span>}
                    </button>
                    <span className="flex shrink-0 items-center gap-2">
                      <DocStatus d={d} today={today} late={due ? due.overdue : undefined} className="hidden sm:inline" />
                      <WhoToggle from={d.from} onChange={(from) => void patch(d.id, { from })} />
                    </span>
                  </div>
                  <DocStatus d={d} today={today} late={due ? due.overdue : undefined} className="-mt-1 mb-1 block pl-7 sm:hidden" />
                  {editing === d.id && (
                    <DocEditor d={d} groups={groupNames(items)} onCancel={() => setEditing(null)} onRemove={() => { setEditing(null); remove(d); }}
                      onSave={(p) => { setEditing(null); void patch(d.id, p); }} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      }) : <p className="py-2 text-[12.5px] text-ink-3">Everything on the list is in.</p>}

      <AddLine onAdd={(d) => void write(client, (list) => addDocs(list, [d]).list)} disabled={items.length >= MAX_DOCS} />
    </div>
  );
}

const groupNames = (items: DocItem[]) => [...new Set([...DOC_GROUPS, ...items.map((d) => d.group)])];

function DocEditor({ d, groups, onSave, onCancel, onRemove }: {
  d: DocItem; groups: string[]; onSave: (p: Partial<DocItem>) => void; onCancel: () => void; onRemove: () => void;
}) {
  const [text, setText] = useState(d.text);
  const [account, setAccount] = useState(d.account ?? '');
  const [group, setGroup] = useState(d.group);
  const [from, setFrom] = useState<DocFrom>(d.from);
  const [note, setNote] = useState(d.note);
  const listId = `doc-groups-${d.id}`;
  const save = () => {
    if (!text.trim()) return;
    onSave({ text: text.trim().slice(0, 300), account: account.trim().slice(0, 20) || null, group: group.trim().slice(0, 60) || OTHER_GROUP, from, note: note.trim().slice(0, 1000) });
  };
  return (
    <div className="mb-2 ml-7 flex flex-col gap-2.5 rounded-xl border border-line bg-sunken/40 p-3" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}>
      <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Document
        <Input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      </label>
      <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-2.5 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
        <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Account
          <Input value={account} maxLength={20} placeholder="1920" className="num" onChange={(e) => setAccount(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Area
          <Input value={group} maxLength={60} list={listId} onChange={(e) => setGroup(e.target.value)} />
          <datalist id={listId}>{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </label>
        <div className="col-span-2 flex flex-col gap-1 text-[12px] font-medium text-ink-2 sm:col-span-1">Provided by
          <Segmented label="Provided by" value={from} onChange={setFrom} options={[{ value: 'client', label: 'Client' }, { value: 'me', label: 'You' }]} />
        </div>
      </div>
      <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Note
        <Textarea rows={2} maxLength={1000} value={note} placeholder="What you agreed, where it is, what is still missing…" onChange={(e) => setNote(e.target.value)} className="min-h-14 font-normal" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={save} disabled={!text.trim()}>Save</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" variant="ghost" onClick={() => onSave({ na: !d.na, done: false, doneOn: null })}>{d.na ? 'Needed after all' : 'Not needed this year'}</Button>
        <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={onRemove}><Trash2 /> Remove</Button>
      </div>
    </div>
  );
}

/** Adds one document. An account at the start ("1920 Kontoutskrift …") goes into its own field. */
function AddLine({ onAdd, disabled }: { onAdd: (d: DocItem) => void; disabled?: boolean }) {
  const [text, setText] = useState('');
  const [from, setFrom] = useState<DocFrom>('client');
  const add = () => {
    const p = parseDocList(text)[0];
    if (!p) return;
    onAdd(newDoc(uid(), { text: p.text, account: p.account, group: guessGroup(p.text, p.account), from: p.from ?? from }));
    setText('');
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
        placeholder="Add a document, e.g. 1920 Kontoutskrift per 31.12" aria-label="Add a document" className="min-w-[200px] flex-1" />
      <Segmented label="Provided by" value={from} onChange={setFrom} options={[{ value: 'client', label: 'Client' }, { value: 'me', label: 'You' }]} />
      <Button onClick={add} disabled={!text.trim() || disabled}>Add</Button>
    </div>
  );
}

// ── Importing a list ───────────────────────────────────────────────────────────

export type ImportTab = 'paste' | 'client';

/** The area for a pasted item: a heading that names a standard area joins it; other headings stay as they are. */
export function areaFor(p: Pick<ParsedDoc, 'text' | 'account' | 'group'>): string {
  if (p.group) {
    const g = guessGroup(p.group, p.account);
    return g !== OTHER_GROUP ? g : p.group;
  }
  return guessGroup(p.text, p.account);
}

export function ImportDocsDialog({ season, client, items, tab, onOpenChange, onAsk }: {
  season: Season; client: Client | null; items: DocItem[]; tab: ImportTab | null; onOpenChange: (o: boolean) => void;
  /** Opens the email to the client, for "Add and ask by email". */
  onAsk?: () => void;
}) {
  return (
    <Dialog open={!!tab && !!client} onOpenChange={onOpenChange} width="max-w-2xl" title={client ? `What to ask ${client.name} for` : 'What to ask for'}
      description="Ask Tripletex’s assistant, paste its answer, and check the list. Ledger only reads what you paste; nothing is sent anywhere.">
      {tab && client && <Importer key={`${client.id}-${tab}`} season={season} client={client} items={items} initial={tab} onAsk={onAsk} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

const PLACEHOLDER = `- 1920 Kontoutskrift per 31.12
- 2220 Årsoppgave for lånet
- Protokoll fra generalforsamlingen
…`;

function Step({ n, title, done, aside, children }: { n: number; title: string; done?: boolean; aside?: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label={title} className="flex gap-3">
      <span className={cn('num mt-px grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition-colors', done ? 'bg-accent text-on-accent' : 'bg-sunken text-ink-2')}>
        {done ? <Check className="size-3" aria-label="Done" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-[13px] font-semibold">{title}</h3>
          {aside}
        </div>
        {children && <div className="mt-2">{children}</div>}
      </div>
    </section>
  );
}

/** The question for Tripletex's assistant: copied in one click, and yours to change; yours is kept for every client. */
function Question({ season, short, onCopied }: { season: Season; short: boolean; onCopied: () => void }) {
  const toast = useToast();
  const { saveSettings } = useStore();
  const own = season.settings.docsPrompt;
  const question = assistantPrompt(season.year, own);
  const [draft, setDraft] = useState<string | null>(null);
  const copy = () => navigator.clipboard.writeText(question).then(
    () => { onCopied(); toast.show('Copied. Paste it into Tripletex’s assistant, then paste its answer here.'); },
    () => toast.show('Your browser didn’t allow copying. Select the question and copy it instead.', { tone: 'error' }));
  const keep = (text: string, done: string) => void saveSettings({ yearEnd: { ...season.settings, docsPrompt: promptToKeep(text, season.year) } })
    .then((ok) => { if (ok) { setDraft(null); toast.show(done); } });

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-2">
        <Textarea aria-label="Your question for Tripletex’s assistant" rows={9} value={draft} onChange={(e) => setDraft(e.target.value)} className="text-[12.5px] leading-relaxed" />
        <p className="text-[11.5px] text-ink-3">It is kept for every client, and {season.year} moves on with the season. Keep client details out of it: the assistant already has the company open.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" disabled={!draft.trim()} onClick={() => keep(draft, 'Saved. Ledger copies your question from now on.')}>Save the question</Button>
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          {own && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => keep('', 'Back to Ledger’s question.')}>Use Ledger’s question</Button>}
        </div>
      </div>
    );
  }
  if (short) {
    return <button onClick={() => void copy()} className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline"><ClipboardCopy className="size-3.5" /> Copy the question again</button>;
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12.5px] text-ink-2">Open the client in Tripletex, ask its assistant this, and copy the answer. It asks only for what the client has to send, one line each.</p>
      <pre aria-label="The question" tabIndex={0} className="max-h-36 overflow-y-auto rounded-lg border border-line bg-sunken px-3 py-2 font-sans text-[12px] leading-relaxed whitespace-pre-wrap text-ink-2">{question}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => void copy()}><ClipboardCopy /> Copy the question</Button>
        <Button size="sm" variant="ghost" onClick={() => setDraft(question)}><Pencil /> Change it</Button>
        {own && <span className="text-[11.5px] text-ink-3">Your own question</span>}
      </div>
    </div>
  );
}

/** Some browsers (Firefox) don't let a page read the clipboard; there the box takes Ctrl+V. */
const canReadClipboard = () => typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';

type Row = { i: number; p: ParsedDoc; own: boolean; dup: boolean; text: string; on: boolean; match: DocMatch | null };
type Mode = 'replace' | 'add';

/** What a line does to the list now: which item it takes the place of, and what it carries over from it. */
function rowHint(r: Row, replacing: boolean): string {
  const old = r.match?.item;
  if (!old) return '';
  if (!replacing) return r.match?.how === 'account' ? `Looks like “${old.text}”, already on the list` : '';
  if (!r.on || !r.text.trim()) return '';
  const status = old.done ? 'ticked off as in' : old.requestedOn ? `asked ${formatDate(old.requestedOn)}` : '';
  if (docKey(old.text) === docKey(r.text)) return status ? `On the list, ${status}` : '';
  return `Replaces “${old.text}”${status ? `, ${status}` : ''}`;
}

function ReviewRow({ r, n, hint, onPick, onEdit }: { r: Row; n: number; hint: string; onPick: (on: boolean) => void; onEdit: (text: string) => void }) {
  return (
    <li className="flex items-start gap-2 px-2.5 py-0.5">
      <input type="checkbox" className="mt-[7px] size-4 shrink-0 accent-[var(--c-accent)]" checked={r.on} aria-label={`Include: ${r.text}`} onChange={(e) => onPick(e.target.checked)} />
      <AccountChip account={r.p.account} className="mt-[5px]" />
      <div className="min-w-0 flex-1">
        <input value={r.text} onChange={(e) => onEdit(e.target.value)} aria-label={`Document ${n}`} maxLength={300}
          className={cn('h-7 w-full rounded-md border border-transparent bg-transparent px-1.5 text-[12.5px] hover:border-line focus:border-accent focus:bg-surface focus:outline-none', !r.on && 'text-ink-3')} />
        {r.p.note && <p className="-mt-0.5 mb-1 px-1.5 text-[11.5px] text-ink-3 [overflow-wrap:anywhere]">{r.p.note}</p>}
        {hint && <p className="-mt-0.5 mb-1 flex items-start gap-1 px-1.5 text-[11.5px] text-ink-3 [overflow-wrap:anywhere]"><ArrowLeftRight className="mt-[2px] size-3 shrink-0" aria-hidden />{hint}</p>}
      </div>
    </li>
  );
}

/** What is on the list now but not in the new one: taken off when the list is replaced, unless kept. */
function Leftovers({ off, keep, today, onKeep }: { off: DocItem[]; keep: (d: DocItem) => boolean; today: ISODate; onKeep: (ds: DocItem[], on: boolean) => void }) {
  const kept = off.filter(keep).length;
  const ownLeft = off.filter((d) => d.from === 'me' && !keep(d));
  return (
    <details className="group rounded-lg border border-dashed border-line-strong">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12.5px] text-ink-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 text-ink-3 transition-transform group-open:rotate-90" />
        <span className="flex-1">Not in the new list: {off.length}, {kept ? `${kept} kept` : 'all taken off'}</span>
      </summary>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1">
        <p className="mr-auto text-[11.5px] text-ink-3">Taken off when you replace the list. What is ticked off as in stays; tick any other to keep it.</p>
        {ownLeft.length > 0 && <button onClick={() => onKeep(ownLeft, true)} className="text-[11.5px] font-medium text-accent hover:underline">Keep your own work ({ownLeft.length})</button>}
      </div>
      <ul aria-label="Not in the new list" className="max-h-[24vh] overflow-y-auto pb-1">
        {off.map((d) => (
          <li key={d.id} className="flex items-center gap-2 px-2.5 py-1">
            <input type="checkbox" className="size-4 shrink-0 accent-[var(--c-accent)]" checked={keep(d)} aria-label={`Keep: ${d.text}`} onChange={(e) => onKeep([d], e.target.checked)} />
            <AccountChip account={d.account} />
            <span className={cn('min-w-0 flex-1 truncate text-[12.5px]', !keep(d) && 'text-ink-3 line-through decoration-ink-3/50')} title={d.text}>{d.text}</span>
            <span className="shrink-0 text-[11px] text-ink-3">{d.from === 'me' ? 'Yours' : 'Client'}</span>
            <DocStatus d={d} today={today} className="hidden shrink-0 sm:inline" />
          </li>
        ))}
      </ul>
    </details>
  );
}

function Importer({ season, client, items, initial, onDone, onAsk }: {
  season: Season; client: Client; items: DocItem[]; initial: ImportTab; onDone: () => void; onAsk?: () => void;
}) {
  const toast = useToast();
  const { today } = useStore();
  const write = useDocWriter(season);
  const [tab, setTab] = useState<ImportTab>(initial);
  const [text, setText] = useState('');
  const [other, setOther] = useState('');
  const [copied, setCopied] = useState(false);
  const [picked, setPicked] = useState<Map<number, boolean>>(new Map());
  const [edits, setEdits] = useState<Map<number, string>>(new Map());
  // The list you bring in is the client's whole list: it takes the place of the one there, unless you add to it.
  const [mode, setMode] = useState<Mode>('replace');
  const [keeps, setKeeps] = useState<Map<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const others = season.rows.filter((r) => r.client.id !== client.id && r.docItems.length);
  const copying = tab === 'client';
  const replacing = mode === 'replace' && items.length > 0;

  const parsed: ParsedDoc[] = useMemo(() => {
    if (tab === 'paste') return parseDocList(text);
    const src = others.find((r) => r.client.id === other)?.docItems ?? [];
    // Notes stay with their client: they can hold its balances.
    return src.map((d) => ({ text: d.text, account: d.account, group: d.group, from: d.from, note: '' }));
  }, [tab, text, other, others]);
  // Your own work is left out of a pasted list unless you tick it; a list copied from a client comes whole.
  const base = parsed.map((p, i) => ({ i, p, own: p.from === 'me', text: edits.get(i) ?? p.text }));
  const asDoc = (b: (typeof base)[number]) => ({ text: b.p.text, account: b.p.account, from: (b.own ? 'me' : 'client') as DocFrom });
  const rows: Row[] = (() => {
    if (replacing) {
      // Each line you keep takes over the item it stands for, with what is ticked off or asked for.
      const on = base.map((b) => picked.get(b.i) ?? (!b.own || copying));
      const live = base.filter((b, k) => on[k] && b.text.trim());
      const m = matchDocs(items, live.map(asDoc));
      const of = new Map(live.map((b, k) => [b.i, m[k]]));
      return base.map((b, k) => ({ ...b, dup: false, on: on[k], match: of.get(b.i) ?? null }));
    }
    // Added to the list: what is on it already is left out, and what looks like it is left unticked.
    const m = matchDocs(items, base.map(asDoc));
    return base.map((b, k) => {
      const match = m[k], dup = match?.how === 'same';
      return { ...b, dup, match, on: !dup && (picked.get(b.i) ?? ((!b.own || copying) && !match)) };
    });
  })();
  const asks = rows.filter((r) => !r.dup && !r.own);
  const mine = rows.filter((r) => !r.dup && r.own);
  const dups = rows.length - asks.length - mine.length;
  const chosen = rows.filter((r) => r.on && r.text.trim());
  const taken = new Set(chosen.flatMap((r) => (r.match ? [r.match.item.id] : [])));
  const off = replacing ? items.filter((d) => !taken.has(d.id)) : [];
  const keep = (d: DocItem) => keeps.get(d.id) ?? d.done;
  const kept = off.filter(keep);
  const room = MAX_DOCS - (replacing ? kept.length : items.length);
  const reset = () => { setPicked(new Map()); setEdits(new Map()); };
  const pick = (i: number) => (on: boolean) => setPicked((m) => new Map(m).set(i, on));
  const edit = (i: number) => (t: string) => setEdits((m) => new Map(m).set(i, t));
  const take = (t: string) => { setText(t); reset(); };

  const pasteClip = () => navigator.clipboard.readText().then(
    (t) => (t.trim() ? take(t) : toast.show('The clipboard is empty. Copy the assistant’s answer first.')),
    () => toast.show('Your browser didn’t allow reading the clipboard. Click in the box and paste with Ctrl+V (⌘V) instead.', { tone: 'error' }));
  const readFile = async (f: File) => {
    try {
      if (/\.(txt|md|markdown)$/i.test(f.name) || f.type.startsWith('text/plain')) take(await f.text());
      else take((await readSheet(f)).rows.map((r) => r.map((c) => cellText(c ?? null)).join('\t')).join('\n'));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'That file couldn’t be read.', { tone: 'error' });
    }
  };
  const add = async (ask: boolean) => {
    if (!chosen.length) return;
    setBusy(true);
    const incoming = chosen.slice(0, room).map((r) => {
      const t = r.text.trim();
      return { d: newDoc(uid(), { text: t, account: r.p.account, group: areaFor({ ...r.p, text: t }), from: r.own ? 'me' : 'client', note: r.p.note }), was: r.match?.item.id ?? null };
    });
    const before = items;
    const stay = new Set(kept.map((d) => d.id));
    const ok = await write(client, (list) => (replacing ? replaceDocs(list, incoming, stay) : addDocs(list, incoming.map((x) => x.d)).list));
    setBusy(false);
    if (!ok) return;
    const n = incoming.length, s = (k: number) => (k === 1 ? '' : 's');
    const undo = () => { void write(client, () => before); };
    toast.show(replacing
      ? `${client.name}’s list is now these ${n} document${s(n)}${kept.length ? `, and ${kept.length} kept from before` : ''}`
      : `Added ${n} document${s(n)} for ${client.name}`, { undo });
    onDone();
    if (ask) onAsk?.();
  };
  const toAsk = chosen.filter((r) => !r.own).length;
  const verb = replacing ? 'Replace' : 'Add';

  const review = rows.length > 0 && (
    <div className="flex flex-col gap-2">
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-sunken/70 px-3 py-2">
          <p className="mr-auto min-w-0 flex-1 basis-56 text-[12.5px] text-ink-2">
            {replacing
              ? <>This becomes {client.name}’s list, in place of the one there now. <span className="text-ink-3">What is ticked off or asked for carries over.</span></>
              : <>Added to the list there now. <span className="text-ink-3">What is on it already is left out.</span></>}
          </p>
          <Segmented label="What to do with the current list" value={mode} onChange={(m) => { setMode(m); setPicked(new Map()); }}
            options={[{ value: 'replace', label: 'Replace it' }, { value: 'add', label: 'Add to it' }]} />
        </div>
      )}
      {asks.length > 0 && (
        <ul aria-label="To ask for" className="max-h-[38vh] overflow-y-auto rounded-lg border border-line py-1">
          {asks.map((r, k) => <ReviewRow key={r.i} r={r} n={k + 1} hint={rowHint(r, replacing)} onPick={pick(r.i)} onEdit={edit(r.i)} />)}
        </ul>
      )}
      {mine.length > 0 && (
        <details open={copying || !asks.length} className="group rounded-lg border border-dashed border-line-strong">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12.5px] text-ink-2 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 shrink-0 text-ink-3 transition-transform group-open:rotate-90" />
            <span className="flex-1">{copying ? `Your own work (${mine.length})` : `Left out: ${mine.length} that look${mine.length === 1 ? 's' : ''} like your own work`}</span>
            {!copying && <span className="hidden text-[11.5px] text-ink-3 sm:inline">avstemming, kontroll, from Tripletex or Altinn</span>}
          </summary>
          <p className="px-3 pb-1 text-[11.5px] text-ink-3">{copying ? 'Kept on the list as yours, not asked for.' : 'Tick any you want on the list; they are kept as yours, not asked for.'}</p>
          <ul aria-label="Your own work" className="max-h-[24vh] overflow-y-auto pb-1">
            {mine.map((r, k) => <ReviewRow key={r.i} r={r} n={asks.length + k + 1} hint={rowHint(r, replacing)} onPick={pick(r.i)} onEdit={edit(r.i)} />)}
          </ul>
        </details>
      )}
      {dups > 0 && <p className="text-[12px] text-ink-3">{dups} already on the list, left out.</p>}
      {off.length > 0 && <Leftovers off={off} keep={keep} today={today} onKeep={(ds, on) => setKeeps((m) => { const n = new Map(m); ds.forEach((d) => n.set(d.id, on)); return n; })} />}
      {chosen.length > room && <p className="text-[12px] text-warn">A list holds up to {MAX_DOCS} documents: only the first {room} of these fit.</p>}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <Segmented label="Source" value={tab} onChange={(t) => { setTab(t); reset(); }}
        options={[{ value: 'paste', label: 'Tripletex or a pasted list' }, { value: 'client', label: 'Another client' }]} />

      {tab === 'paste' ? (
        <>
          <Step n={1} title="Ask Tripletex’s assistant" done={copied || !!text.trim()} aside={text.trim() ? <Question season={season} short onCopied={() => setCopied(true)} /> : undefined}>
            {!text.trim() && <Question season={season} short={false} onCopied={() => setCopied(true)} />}
          </Step>
          <Step n={2} title="Paste its answer" done={rows.length > 0}>
            <div className="flex flex-col gap-2">
              <Textarea aria-label="The list" rows={text.trim() ? 4 : 5} value={text} placeholder={PLACEHOLDER} onChange={(e) => take(e.target.value)} className="text-[12.5px]" />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                {canReadClipboard() && <Button size="sm" onClick={() => void pasteClip()}><ClipboardPaste /> Paste from the clipboard</Button>}
                <Button size="sm" variant="ghost" onClick={() => file.current?.click()}><FileUp /> Choose a file…</Button>
                <input ref={file} type="file" hidden accept=".txt,.md,.csv,.xlsx,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readFile(f); }} />
                <span className="text-[11.5px] text-ink-3">Or a list from an email or a spreadsheet (text, CSV or .xlsx).</span>
              </div>
              {text.trim() && !rows.length && <p className="text-[12.5px] text-ink-3">No documents found in that. One per line, a bullet list or a table works.</p>}
            </div>
          </Step>
          {rows.length > 0 && (
            <Step n={3} title="Check what to ask for" aside={<span className="text-[12px] text-ink-3">Click a line to change its wording; it goes in the email as it reads here.</span>}>
              {review}
            </Step>
          )}
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Copy the list from
            <select value={other} onChange={(e) => { setOther(e.target.value); reset(); }} className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[13px]">
              <option value="">Choose a client…</option>
              {others.map((r) => <option key={r.client.id} value={r.client.id}>{r.client.name} ({r.docItems.length})</option>)}
            </select>
            {!others.length && <span className="text-[11.5px] font-normal text-ink-3">No other client in the season has a list yet.</span>}
          </label>
          {review}
        </>
      )}

      <div className="sticky -bottom-4 z-10 -mx-5 -mb-4 flex flex-wrap items-center gap-2 border-t border-line bg-surface px-5 py-3">
        <p className="mr-auto text-[12.5px] text-ink-2" aria-live="polite">
          {rows.length > 0 && <><span className="num font-semibold text-ink">{toAsk}</span> to ask for{chosen.length > toAsk && <span className="text-ink-3"> · {chosen.length - toAsk} of your own</span>}
            {kept.length > 0 && <span className="text-ink-3"> · {kept.length} kept</span>}</>}
        </p>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        {onAsk && toAsk > 0
          ? <>
            <Button loading={busy} disabled={room <= 0} onClick={() => void add(false)}>{replacing ? 'Replace the list' : `Add ${chosen.length}`}</Button>
            <Button variant="primary" loading={busy} disabled={room <= 0} onClick={() => void add(true)}><Mail /> {verb} and ask by email</Button>
          </>
          : <Button variant="primary" loading={busy} disabled={!chosen.length || room <= 0} onClick={() => void add(false)}>
            {replacing ? <><ArrowLeftRight /> Replace the list</> : <><Copy /> Add {chosen.length || ''} document{chosen.length === 1 ? '' : 's'}</>}
          </Button>}
      </div>
    </div>
  );
}

/** A small stacked bar for a list: in, waiting on the client, and not yet. */
export function DocBar({ items, today, className }: { items: DocItem[]; today: ISODate; className?: string }) {
  const s = docsSummary(items, today);
  const waiting = items.filter((d) => !d.na && !d.done && d.from === 'client' && d.requestedOn).length;
  const rest = s.total - s.done - waiting;
  const seg = (n: number, cls: string) => (n > 0 ? <span className={cn('h-full', cls)} style={{ flexGrow: n }} /> : null);
  return (
    <span role="img" aria-label={`${s.done} in, ${waiting} waiting on the client, ${rest} not yet`} title={`${s.done} in · ${waiting} waiting on the client · ${rest} not yet`}
      className={cn('flex h-1.5 gap-[2px] overflow-hidden rounded-full', !s.total && 'bg-sunken', className)}>
      {seg(s.done, 'bg-ok')}{seg(waiting, 'bg-info')}{seg(rest, 'bg-line-strong')}
    </span>
  );
}
