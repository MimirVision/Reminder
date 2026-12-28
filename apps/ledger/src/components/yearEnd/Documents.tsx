// The season's documentation at a glance: how much is in, what the clients still owe and for how long, what hasn't
// been asked for, and your own part. Each client's list opens in place to tick off; "What's missing" shows every open
// item across the clients by area. Asking is one email per client from its list, sent from your own email program.
import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronRight, CircleCheckBig, Copy, FileText, ListPlus, Mail, SearchX, SkipForward } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays, type ISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import type { Lang } from '../../lib/documentRequest';
import type { Client } from '../../lib/types';
import {
  addDocs, carryOver, defaultDocsDue, docKey, docsSummary, fromClient, groupDocs, lastAsked, MAX_DOCS, newDoc, standardDocs, uid, type DocItem,
} from '../../lib/yearEndDocs';
import { yearEndRequestEmail } from '../../lib/yearEndTexts';
import { ClientAvatar } from '../../ui/avatar';
import { Pill } from '../../ui/badges';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Checkbox, Chips, Field, Input, SearchInput, Segmented, Textarea } from '../../ui/field';
import { Bar } from '../../ui/meter';
import { Notice } from '../../ui/notice';
import { Dialog, DialogFoot } from '../../ui/overlay';
import { EmptyState } from '../../ui/states';
import { StatTile } from '../../ui/stats';
import { useToast } from '../../ui/toast';
import { FormPill } from './bits';
import { AccountChip, DocBar, DocChecklist, ImportDocsDialog, TickBox, useDocWriter, useFollowUp, WHO_LABEL, type ImportTab } from './DocList';
import type { Season, SeasonRow } from './useSeason';
import { byName } from '../../lib/names';

type Filter = 'all' | 'overdue' | 'waiting' | 'notAsked' | 'mine' | 'gaps' | 'noList' | 'complete';
type View = 'clients' | 'missing';
const VIEW_KEY = 'ledger-year-end-docs-view';

const matches = (f: Filter, r: SeasonRow) => {
  const s = r.docs;
  switch (f) {
    case 'overdue': return !!r.docsDue?.overdue;
    case 'waiting': return s.client.requested > 0 && s.client.done < s.client.total && s.waitingDays !== null;
    case 'notAsked': return s.client.notAsked > 0;
    case 'mine': return s.mine.done < s.mine.total;
    case 'gaps': return !!r.tb?.missing;
    case 'noList': return r.docItems.length === 0;
    case 'complete': return s.total > 0 && s.done === s.total;
    default: return true;
  }
};

/** The list a client without one gets: last year's when there is one, else the standard list for its profile. */
function startingList(season: Season, client: Client): DocItem[] {
  const prev = season.read(client, season.year - 1);
  if (prev?.docs.length) return carryOver(prev.docs, season.year - 1, season.year, uid);
  return standardDocs(season.current(client).profile, season.year).map((t) => newDoc(uid(), t));
}

export function DocumentsView({ season, onRequest, onOpen }: { season: Season; onRequest: (ids: string[]) => void; onOpen: (r: SeasonRow) => void }) {
  const { today } = useStore();
  const toast = useToast();
  const { rows } = season;
  const [view, setViewState] = useState<View>(() => { try { return localStorage.getItem(VIEW_KEY) === 'missing' ? 'missing' : 'clients'; } catch { return 'clients'; } });
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState<{ id: string; tab: ImportTab } | null>(null);

  const totals = useMemo(() => {
    const items = rows.flatMap((r) => r.docItems);
    const s = docsSummary(items, today);
    const waitingRows = rows.filter((r) => matches('waiting', r));
    return {
      s,
      waitingDocs: items.filter((d) => !d.na && !d.done && d.from === 'client' && d.requestedOn).length,
      waitingClients: waitingRows.length,
      overdue: rows.filter((r) => r.docsDue?.overdue),
      nextDue: waitingRows.map((r) => r.docsDue?.date).filter((d): d is ISODate => !!d).sort()[0] ?? null,
      notAskedClients: rows.filter((r) => matches('notAsked', r)).length,
      noList: rows.filter((r) => !r.docItems.length),
      toAsk: rows.filter((r) => r.docs.client.requested === 0 && r.views.some((v) => v.key === 'docs' && (v.state === 'todo' || v.state === 'doing'))),
      toRemind: rows.filter((r) => r.docsDue?.overdue && r.docsDue.asked),
    };
  }, [rows, today]);

  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => matches(filter, r) && (!needle || r.client.name.toLowerCase().includes(needle) || r.docItems.some((d) => d.text.toLowerCase().includes(needle))));
  const importRow = importing ? rows.find((r) => r.client.id === importing.id) ?? null : null;

  const giveLists = async () => {
    const list = totals.noList;
    const ok = await season.updateMany(list.map((r) => r.client), (d, c) => ({ ...d, docs: startingList(season, c).slice(0, MAX_DOCS), docIds: [] }));
    if (ok) toast.show(`Made document lists for ${list.length} client${list.length === 1 ? '' : 's'}`, { undo: () => { void season.updateMany(list.map((r) => r.client), (d) => ({ ...d, docs: [] })); } });
  };

  if (!rows.length) return <EmptyState icon={FileText} title="No clients in the season" />;
  const filters: { value: Filter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: rows.length },
    { value: 'overdue', label: 'Past the deadline', count: totals.overdue.length },
    { value: 'waiting', label: 'Waiting on client', count: totals.waitingClients },
    { value: 'notAsked', label: 'Not asked', count: totals.notAskedClients },
    { value: 'mine', label: 'Your part open', count: rows.filter((r) => matches('mine', r)).length },
    { value: 'gaps', label: 'Accounts without documents', count: rows.filter((r) => matches('gaps', r)).length },
    { value: 'noList', label: 'No list', count: totals.noList.length },
    { value: 'complete', label: 'Complete', count: rows.filter((r) => matches('complete', r)).length },
  ];
  const s = totals.s;
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

  return (
    <div className="flex flex-col gap-4">
      <Card><div role="list" aria-label="Documentation so far" className="grid grid-cols-2 gap-px bg-line xl:grid-cols-4">
        <StatTile label="In place" value={s.done} of={s.total} detail={s.total ? `${Math.round((s.done / s.total) * 100)}% of the documentation` : 'No lists yet'} />
        <StatTile label="Waiting on clients" value={totals.waitingDocs} tone={totals.overdue.length ? 'warn' : undefined}
          detail={!totals.waitingClients ? 'Nothing awaited' : [`from ${plural(totals.waitingClients, 'client')}`,
            totals.overdue.length ? `${totals.overdue.length} past the deadline` : totals.nextDue ? `first due ${formatDate(totals.nextDue)}` : ''].filter(Boolean).join(', ')}
          action={totals.toRemind.length > 0 && <Button size="sm" onClick={() => onRequest(totals.toRemind.map((r) => r.client.id))}><Mail /> Remind {totals.toRemind.length}</Button>} />
        <StatTile label="Not asked for yet" value={s.client.notAsked}
          detail={totals.notAskedClients || totals.noList.length ? [totals.notAskedClients && plural(totals.notAskedClients, 'client'), totals.noList.length && `${totals.noList.length} without a list`].filter(Boolean).join(', ') : 'Every client has been asked'}
          action={totals.toAsk.length > 0 && <Button size="sm" onClick={() => onRequest(totals.toAsk.map((r) => r.client.id))}><Mail /> Ask {totals.toAsk.length}</Button>} />
        <StatTile label="Your part left" value={s.mine.total - s.mine.done} detail={s.mine.total ? `${s.mine.done} of ${s.mine.total} done` : 'Reconciliations and reports'} />
      </div></Card>

      {totals.noList.length > 0 && (
        <Notice icon={ListPlus} title={`${totals.noList.length} client${totals.noList.length === 1 ? ' has' : 's have'} no document list.`}
          actions={<Button size="sm" onClick={() => void giveLists()}>Make {totals.noList.length === 1 ? 'the list' : `${totals.noList.length} lists`}</Button>}>
          Each gets last year’s list where there is one, otherwise the standard list for its profile.
        </Notice>
      )}

      <section aria-label="Documents" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <SearchInput value={q} onChange={setQ} label="Search the documents" placeholder="Search client or document" className="w-full sm:w-72" />
          <span className="sm:ml-auto"><Segmented label="View" value={view} onChange={setView} options={[{ value: 'clients', label: 'By client' }, { value: 'missing', label: 'What’s missing' }]} /></span>
        </div>
        <Card>
          <div className="border-b border-line px-2 py-2"><Chips label="Show" value={filter} onChange={setFilter} options={filters} /></div>
          {view === 'clients'
            ? <ByClient season={season} rows={shown} open={open} setOpen={setOpen} onRequest={onRequest} onOpen={onOpen} onImport={(id, tab) => setImporting({ id, tab })} />
            : <Missing season={season} rows={shown} needle={needle} onOpen={onOpen} />}
        </Card>
      </section>
      <ImportDocsDialog season={season} client={importRow?.client ?? null} items={importRow?.docItems ?? []} tab={importing?.tab ?? null} onOpenChange={(o) => !o && setImporting(null)}
        onAsk={importRow ? () => onRequest([importRow.client.id]) : undefined} />
    </div>
  );
}

function statusLine(r: SeasonRow): { text: string; tone: string } {
  const s = r.docs;
  if (!r.docItems.length) return { text: 'No list yet', tone: 'text-ink-3' };
  if (s.done === s.total) {
    const last = r.docItems.map((d) => d.doneOn ?? '').sort().at(-1);
    return { text: `All in${last ? ` ${formatDate(last)}` : ''}`, tone: 'text-ok' };
  }
  const waiting = s.client.total - s.client.done - s.client.notAsked;
  const due = r.docsDue;
  if (due?.overdue) return { text: `${due.missing} missing · ${-due.daysLeft} day${due.daysLeft === -1 ? '' : 's'} late`, tone: 'text-danger' };
  if (waiting > 0) {
    if (!due) return { text: `Waiting for ${waiting}`, tone: 'text-ink-2' };
    return { text: `Waiting for ${waiting} · ${due.daysLeft === 0 ? 'due today' : `due ${formatDate(due.date)}`}`, tone: due.daysLeft <= 3 ? 'text-warn' : 'text-ink-2' };
  }
  if (s.client.notAsked > 0) return { text: `${s.client.notAsked} not asked for`, tone: 'text-ink-2' };
  return { text: `Your part: ${s.mine.total - s.mine.done} left`, tone: 'text-ink-2' };
}

function ByClient({ season, rows, open, setOpen, onRequest, onOpen, onImport }: {
  season: Season; rows: SeasonRow[]; open: Set<string>; setOpen: (s: Set<string>) => void;
  onRequest: (ids: string[]) => void; onOpen: (r: SeasonRow) => void; onImport: (id: string, tab: ImportTab) => void;
}) {
  const { today } = useStore();
  if (!rows.length) return <EmptyState compact icon={SearchX} title="No clients here" body="Nothing matches this filter and search." />;
  const toggle = (id: string) => { const n = new Set(open); if (n.has(id)) n.delete(id); else n.add(id); setOpen(n); };
  return (
    <ul className="@container divide-y divide-line/70">
      {rows.map((r) => {
        const isOpen = open.has(r.client.id);
        const st = statusLine(r);
        const s = r.docs;
        const ask = s.client.notAsked > 0 || (s.client.total === 0 && !r.docItems.length);
        return (
          <li key={r.client.id}>
            <div className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-[18px] py-2.5 transition-colors @min-[52rem]:flex @min-[52rem]:gap-x-4 @min-[52rem]:py-2', isOpen ? 'bg-band' : 'hover:bg-hover/60')}>
              <h2 className="flex min-w-0 flex-1"><button onClick={() => toggle(r.client.id)} aria-expanded={isOpen} aria-label={`${r.client.name}: ${s.done} of ${s.total} in`} className="flex min-h-7 min-w-0 flex-1 items-center gap-2.5 text-left">
                <ChevronRight aria-hidden className={cn('-ml-1 size-4 shrink-0 text-ink-3 transition-transform', isOpen && 'rotate-90')} />
                <ClientAvatar id={r.client.id} name={r.client.name} />
                <span className="truncate text-body font-medium">{r.client.name}</span>
                <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
                {!!r.tb?.missing && <span title="Accounts in the saldobalanse with a balance but nothing on the list"><Pill tone="warn">{r.tb.missing} account{r.tb.missing === 1 ? '' : 's'} open</Pill></span>}
              </button></h2>
              <span className="flex min-w-0 items-center gap-3 @max-[52rem]:order-1 @max-[52rem]:col-span-2 @max-[52rem]:pl-14">
                <DocBar items={r.docItems} today={today} className="w-20 shrink-0 @min-[36rem]:w-28" />
                <span className="num w-10 shrink-0 text-small text-ink-3">{s.total ? `${s.done}/${s.total}` : '—'}</span>
                <span className={cn('num min-w-0 truncate text-small @min-[52rem]:w-48', st.tone)}>{st.text}</span>
              </span>
              <span className="flex shrink-0 justify-end @max-[52rem]:-mr-2 @min-[52rem]:w-[88px]">
                {(s.client.total > s.client.done || !r.docItems.length) && <Button size="sm" variant={r.docsDue?.overdue ? 'secondary' : 'ghost'} onClick={() => onRequest([r.client.id])}><Mail /> {ask ? 'Ask' : 'Remind'}</Button>}
              </span>
            </div>
            {isOpen && (
              <div className="border-t border-line/70 px-[18px] pt-4 pb-5 sm:pl-[72px]">
                <DocChecklist heading="h3" season={season} client={r.client} items={r.docItems} onAsk={() => onRequest([r.client.id])} onImport={(tab = 'paste') => onImport(r.client.id, tab)} />
                <button onClick={() => onOpen(r)} className="mt-4 text-small font-medium text-accent hover:underline">Open the year-end for {r.client.name}</button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Everything still missing across the clients, by area and then by document: each document once, with the clients
 *  it is missing for. Ticking a client marks its item as in. */
function Missing({ season, rows, needle, onOpen }: { season: Season; rows: SeasonRow[]; needle: string; onOpen: (r: SeasonRow) => void }) {
  const { today } = useStore();
  const toast = useToast();
  const write = useDocWriter(season);
  const open = rows.flatMap((r) => r.docItems.filter((d) => !d.done && !d.na && (!needle || d.text.toLowerCase().includes(needle) || r.client.name.toLowerCase().includes(needle)))
    .map((d) => ({ d, row: r })));
  if (!open.length) {
    return rows.some((r) => r.docItems.length)
      ? <EmptyState compact icon={CircleCheckBig} tone="ok" title="Nothing missing here." />
      : <EmptyState compact icon={FileText} title="No lists yet" body="Make a client’s list, and what is missing from it shows here." />;
  }

  // The same document on several clients' lists is one line.
  const byDoc = new Map<string, { id: string; text: string; account: string | null; group: string; from: DocItem['from']; who: typeof open }>();
  for (const x of open) {
    const k = `${x.d.group}|${x.d.from}|${docKey(x.d.text.replace(/\b(19|20)\d{2}\b/g, ''))}`;
    const e = byDoc.get(k);
    if (e) e.who.push(x); else byDoc.set(k, { id: k, text: x.d.text, account: x.d.account, group: x.d.group, from: x.d.from, who: [x] });
  }
  const set = (x: (typeof open)[number], done: boolean) =>
    write(x.row.client, (list) => list.map((d) => (d.id === x.d.id ? { ...d, done, doneOn: done ? today : null } : d)));
  const tick = (x: (typeof open)[number]) => void set(x, true).then((ok) => ok && toast.show(`In: ${x.d.text} · ${x.row.client.name}`, { undo: () => { void set(x, false); } }));

  return (
    <div>
      {groupDocs([...byDoc.values()]).map((g) => (
        <section key={g.group} aria-label={g.group} className="border-b border-line last:border-0">
          <h2 className="flex h-9 items-center gap-2 border-b border-line/70 bg-band px-[18px] text-small font-semibold">{g.group}
            <span className="num font-normal text-ink-3">{g.items.reduce((n, e) => n + e.who.length, 0)}</span></h2>
          <ul className="divide-y divide-line/70">
            {g.items.map((e) => (
              <li key={e.id} className="px-[18px] py-3">
                <div className="flex items-start gap-2.5">
                  <span className="min-w-0 flex-1 text-body leading-snug font-medium [overflow-wrap:anywhere]">{e.text}</span>
                  <AccountChip account={e.account} className="mt-px" />
                  <span className="shrink-0 text-small text-ink-3">{e.from === 'me' ? `${WHO_LABEL.me}, ` : ''}<span className="num">{e.who.length} client{e.who.length === 1 ? '' : 's'}</span></span>
                </div>
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Missing for: ${e.text}`}>
                  {[...e.who].sort((a, b) => byName(a.row.client, b.row.client)).map((x) => {
                    const since = x.d.requestedOn ? diffDays(today, lastAsked(x.d)!) : null;
                    return (
                      <li key={`${x.row.client.id}-${x.d.id}`} className="inline-flex h-7 max-w-full items-center gap-2 rounded-md border border-line bg-surface pr-2.5 pl-1.5">
                        <TickBox checked={false} label={`Mark as in: ${x.d.text}, ${x.row.client.name}`} onClick={() => tick(x)} />
                        <button onClick={() => onOpen(x.row)} className="max-w-[13rem] truncate text-small text-ink-2 hover:text-accent" title={`Open ${x.row.client.name}`}>{x.row.client.name}</button>
                        {since !== null && (
                          <span className={cn('num text-caption', since >= 10 ? 'text-warn' : 'text-ink-3')}
                            title={`Asked ${formatDate(x.d.requestedOn!)}${x.d.remindedOn ? `, reminded ${formatDate(x.d.remindedOn)}` : ''}`}>
                            {diffDays(today, x.d.requestedOn!)}d
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ── Asking by email ────────────────────────────────────────────────────────────

/** Asks one client after another: each email written from its list, opened in your email program, then recorded. */
export function RequestWizard({ season, clientIds, open, onOpenChange }: { season: Season; clientIds: string[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={clientIds.length === 1 ? 'Ask for the year-end documents' : `Ask ${clientIds.length} clients for their year-end documents`} width="max-w-2xl"
      description="Ledger writes each email from the client’s document list; your own email program sends it. Nothing is sent from Ledger.">
      {open && <Wizard season={season} clientIds={clientIds} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function Wizard({ season, clientIds, onDone }: { season: Season; clientIds: string[]; onDone: () => void }) {
  const { snap, today, clientById, saveSettings } = useStore();
  const toast = useToast();
  const write = useDocWriter(season);
  const follow = useFollowUp(season);
  const [remind, setRemind] = useState(season.settings.followUp);
  const [i, setI] = useState(0);
  const [asked, setAsked] = useState(0);
  const [lang, setLang] = useState<Lang>((snap.workspace.settings.documentRequestLang as Lang) ?? 'nb');
  // Two weeks (the season's setting), counted from 1 January when asked before the year ends.
  const [by, setBy] = useState<ISODate>(() => defaultDocsDue(today, season.year, season.settings.docsDays));
  const clients = useMemo(() => clientIds.map((id) => clientById.get(id)).filter((c): c is Client => !!c), [clientIds, clientById]);
  const client = clients[i];
  const row = season.rows.find((r) => r.client.id === client?.id);
  const plan = useMemo(() => {
    if (!client) return null;
    const items = row?.docItems ?? [];
    const open = fromClient(items).filter((d) => !d.done);
    // A client without a list gets one first: last year's, or the standard one. Only the client's part goes in the email.
    if (!items.length) {
      const start = startingList(season, client);
      return { fresh: start, ask: fromClient(start) };
    }
    return { fresh: [] as DocItem[], ask: open };
  }, [client, row, season]);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [to, setTo] = useState('');
  const [edited, setEdited] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = client?.id ?? '';
  const [forKey, setForKey] = useState('');
  if (key !== forKey) { setForKey(key); setSkip(new Set()); setTo(client?.contactEmail ?? ''); setEdited(null); }

  if (!client || !plan) {
    return (
      <EmptyState compact icon={asked ? Check : Mail} tone={asked ? 'ok' : undefined} title={asked ? `Asked ${asked} client${asked === 1 ? '' : 's'}` : 'Nothing was sent'}
        body={`Tick the documents off as they arrive. ${remind ? `On ${formatDate(by)} a follow-up task reminds you of anything still missing.` : `Clients still missing something after ${formatDate(by)} show as past the deadline.`}`}
        action={<Button onClick={onDone}>Close</Button>} />
    );
  }

  const ordered = groupDocs(plan.ask).flatMap((g) => g.items);
  const chosen = ordered.filter((d) => !skip.has(d.id));
  const again = chosen.some((d) => d.requestedOn);
  const sender = snap.workspace.settings.displayName?.trim() || '';
  const draft = yearEndRequestEmail({ lang, client, year: season.year, docs: chosen.map((d) => ({ text: d.text, group: d.group })), by, sender, again });
  const mail = edited ?? draft;
  const next = () => (i + 1 < clients.length ? setI(i + 1) : setI(clients.length));

  const record = () => {
    const ids = new Set(chosen.map((d) => d.id));
    return write(client, (list) => {
      const base = plan.fresh.length && !list.length ? addDocs(list, plan.fresh).list : list;
      return base.map((d) => (ids.has(d.id) ? (d.requestedOn ? { ...d, remindedOn: today } : { ...d, requestedOn: today }) : d));
    }).then((ok) => ok && season.update(client, (d) => ({
      ...d, docsRequestedOn: d.docsRequestedOn ?? today, docsDueBy: by, checklist: { ...d.checklist, 'plan-docs': { done: true, on: today } },
    }))).then(async (ok) => {
      // The follow-up task reminds you on the deadline; a reminder email moves it to the new date.
      const task = follow.taskOf(client);
      if (ok && (remind || (task && task.status !== 'done' && task.status !== 'cancelled'))) await follow.schedule(client, by, plan.ask);
      return ok;
    });
  };
  const send = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const a = document.createElement('a');
    a.href = `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
    a.click();
    const ok = await record();
    setBusy(false);
    if (!ok) return;
    setAsked((n) => n + 1);
    if (lang !== snap.workspace.settings.documentRequestLang) void saveSettings({ documentRequestLang: lang });
    next();
  };
  const copy = () => navigator.clipboard.writeText(`${mail.subject}\n\n${mail.body}`).then(
    () => toast.show('Copied. Paste it into an email.'), () => toast.show('Your browser didn’t allow copying.', { tone: 'error' }));

  return (
    <div className="flex flex-col gap-4">
      {clients.length > 1 && (
        <div className="flex items-center gap-3">
          <Bar value={i} total={clients.length} className="flex-1" />
          <span className="num text-small text-ink-3">{i + 1} of {clients.length}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        <ClientAvatar id={client.id} name={client.name} />
        <h3 className="text-body font-semibold">{client.name}</h3>
        {row && <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />}
        {again && <Pill tone="warn">Reminder</Pill>}
        {plan.fresh.length > 0 && <Pill tone="accent">New list: {plan.fresh.length} documents</Pill>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h4 className="flex items-baseline justify-between text-small font-medium text-ink-2">What to ask for <span className="num font-normal text-ink-3">{chosen.length} of {ordered.length}</span></h4>
            <ul className="flex max-h-60 flex-col overflow-y-auto rounded-lg border border-line py-1">
              {ordered.length ? ordered.map((d) => (
                <li key={d.id}>
                  <label className="flex cursor-pointer items-start gap-2.5 px-3 py-1.5 text-small hover:bg-hover/60">
                    <input type="checkbox" className="mt-px" checked={!skip.has(d.id)}
                      onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(d.id); else n.add(d.id); return n; })} />
                    <span className={cn('min-w-0 flex-1', skip.has(d.id) && 'text-ink-3 line-through')} lang="nb">{d.text}
                      {d.requestedOn && <span className="block text-caption text-ink-3" lang="en">asked {formatDate(lastAsked(d)!)}</span>}
                    </span>
                  </label>
                </li>
              )) : <li className="px-3 py-3 text-small text-ink-3">Everything the client is to send has arrived.</li>}
            </ul>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Deadline" className="min-w-36 flex-1">{(p) => <Input {...p} type="date" value={by} min={today} onChange={(e) => e.target.value && setBy(e.target.value)} className="num" />}</Field>
            <Segmented label="Language" value={lang} onChange={(v) => { setLang(v); setEdited(null); }} options={[{ value: 'nb', label: 'Norsk' }, { value: 'en', label: 'English' }]} />
          </div>
          <Checkbox checked={remind} onChange={setRemind} label={`Remind me on ${formatDate(by)} if anything is still missing`}
            description="A follow-up task, due that day. It is done by itself once everything has come in." />
        </div>
        <div className="flex flex-col gap-4">
          <Field label="To">{(p) => <Input {...p} type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.no" />}</Field>
          <Field label="Subject">{(p) => <Input {...p} value={mail.subject} onChange={(e) => setEdited({ ...mail, subject: e.target.value })} />}</Field>
          <Field label="Email" className="flex-1">{(p) => <Textarea {...p} rows={11} value={mail.body} onChange={(e) => setEdited({ ...mail, body: e.target.value })} className="flex-1 text-small leading-relaxed" />}</Field>
        </div>
      </div>
      <DialogFoot aside={<Button variant="ghost" className="-ml-3" onClick={copy}><Copy /> Copy</Button>}>
        {clients.length > 1 && <Button onClick={next}><SkipForward /> Skip</Button>}
        <Button variant="primary" loading={busy} disabled={!chosen.length} onClick={() => void send()}>
          <Mail /> Open email{clients.length > 1 && i + 1 < clients.length ? <> &amp; next <ArrowRight /></> : ''}
        </Button>
      </DialogFoot>
    </div>
  );
}
