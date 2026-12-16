// The season's documentation at a glance: how much is in, what the clients still owe and for how long, what hasn't
// been asked for, and your own part. Each client's list opens in place to tick off; "What's missing" shows every open
// item across the clients by area. Asking is one email per client from its list, sent from your own email program.
import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronRight, ClipboardList, Copy, FileCheck2, FileText, Hourglass, ListPlus, Mail, Search, SkipForward, UserRound } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays, type ISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import type { Lang } from '../../lib/documentRequest';
import type { Client } from '../../lib/types';
import {
  addDocs, carryOver, defaultDocsDue, docKey, docsSummary, fromClient, groupDocs, lastAsked, MAX_DOCS, newDoc, standardDocs, uid, type DocItem,
} from '../../lib/yearEndDocs';
import { yearEndRequestEmail } from '../../lib/yearEndTexts';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Checkbox, Input, Segmented, Textarea } from '../../ui/field';
import { Dialog } from '../../ui/overlay';
import { EmptyState } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { Bar, FormPill, Panel } from './bits';
import { AccountChip, DocBar, DocChecklist, ImportDocsDialog, TickBox, useDocWriter, useFollowUp, WHO_LABEL, type ImportTab } from './DocList';
import type { Season, SeasonRow } from './useSeason';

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
  const FILTERS: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: 'All', n: rows.length },
    { id: 'overdue', label: 'Past the deadline', n: totals.overdue.length },
    { id: 'waiting', label: 'Waiting on client', n: totals.waitingClients },
    { id: 'notAsked', label: 'Not asked', n: totals.notAskedClients },
    { id: 'mine', label: 'Your part open', n: rows.filter((r) => matches('mine', r)).length },
    { id: 'gaps', label: 'Accounts without documents', n: rows.filter((r) => matches('gaps', r)).length },
    { id: 'noList', label: 'No list', n: totals.noList.length },
    { id: 'complete', label: 'Complete', n: rows.filter((r) => matches('complete', r)).length },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" role="group" aria-label="Documentation so far">
        <Tile icon={FileCheck2} label="In place" value={<><span className="num">{totals.s.done}</span><span className="text-[15px] font-medium text-ink-3"> / <span className="num">{totals.s.total}</span></span></>}
          sub={totals.s.total ? `${Math.round((totals.s.done / totals.s.total) * 100)} % of the season’s documentation` : 'No lists yet'}>
          <Bar done={totals.s.done} total={totals.s.total} className="mt-2" />
        </Tile>
        <Tile icon={Hourglass} label="Waiting on clients" tone={totals.overdue.length ? 'warn' : undefined}
          value={<span className="num">{totals.waitingDocs}</span>}
          sub={!totals.waitingClients ? 'Nothing awaited' : [`from ${totals.waitingClients} client${totals.waitingClients === 1 ? '' : 's'}`,
            totals.overdue.length ? `${totals.overdue.length} past the deadline` : totals.nextDue ? `first due ${formatDate(totals.nextDue)}` : ''].filter(Boolean).join(' · ')}
          action={totals.toRemind.length > 0 && <Button size="sm" onClick={() => onRequest(totals.toRemind.map((r) => r.client.id))}><Mail /> Remind {totals.toRemind.length}</Button>} />
        <Tile icon={Mail} label="Not asked for yet" value={<span className="num">{totals.s.client.notAsked}</span>}
          sub={totals.notAskedClients || totals.noList.length ? [totals.notAskedClients && `${totals.notAskedClients} client${totals.notAskedClients === 1 ? '' : 's'}`, totals.noList.length && `${totals.noList.length} without a list`].filter(Boolean).join(' · ') : 'Every client has been asked'}
          action={totals.toAsk.length > 0 && <Button size="sm" variant="primary" onClick={() => onRequest(totals.toAsk.map((r) => r.client.id))}><Mail /> Ask {totals.toAsk.length}</Button>} />
        <Tile icon={UserRound} label="Your part" value={<span className="num">{totals.s.mine.total - totals.s.mine.done}</span>}
          sub={totals.s.mine.total ? `left · ${totals.s.mine.done} of ${totals.s.mine.total} done` : 'Reconciliations and reports you have in place'} />
      </div>

      {totals.noList.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-accent/25 bg-accent-soft/50 px-4 py-2.5 text-[12.5px] text-ink-2">
          <ListPlus className="size-4 text-accent" />
          <span className="min-w-0 flex-1"><span className="font-medium text-ink">{totals.noList.length} client{totals.noList.length === 1 ? ' has' : 's have'} no document list.</span> Each gets last year’s list where there is one, otherwise the standard list for its profile.</span>
          <Button size="sm" variant="primary" onClick={() => void giveLists()}>Make {totals.noList.length === 1 ? 'the list' : `${totals.noList.length} lists`}</Button>
        </div>
      )}

      <Panel title="Documentation" icon={ClipboardList} label="Documents"
        sub={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Legend cls="bg-ok" label="In" /><Legend cls="bg-info" label="Waiting on the client" /><Legend cls="bg-line-strong" label="Not yet" />
        </span>}
        actions={<Segmented label="View" value={view} onChange={setView} options={[{ value: 'clients', label: 'By client' }, { value: 'missing', label: 'What’s missing' }]} />}
        bodyClass="px-0 pb-0">
        <div className="flex flex-wrap items-center gap-2 border-y border-line px-5 py-2.5">
          <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button key={f.id} role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}
                className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors',
                  filter === f.id ? 'border-accent/40 bg-accent-soft text-accent-ink' : 'border-line text-ink-3 hover:text-ink')}>
                {f.label}<span className="num text-[11px] opacity-80">{f.n}</span>
              </button>
            ))}
          </div>
          <label className="relative ml-auto w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Client or document" aria-label="Search the documents" className="pl-8" />
          </label>
        </div>
        {view === 'clients'
          ? <ByClient season={season} rows={shown} open={open} setOpen={setOpen} onRequest={onRequest} onOpen={onOpen} onImport={(id, tab) => setImporting({ id, tab })} />
          : <Missing season={season} rows={shown} needle={needle} onOpen={onOpen} />}
      </Panel>
      <ImportDocsDialog season={season} client={importRow?.client ?? null} items={importRow?.docItems ?? []} tab={importing?.tab ?? null} onOpenChange={(o) => !o && setImporting(null)}
        onAsk={importRow ? () => onRequest([importRow.client.id]) : undefined} />
    </div>
  );
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2"><span className={cn('size-2 rounded-full', cls)} />{label}</span>;
}

function Tile({ icon: Icon, label, value, sub, tone, action, children }: {
  icon: typeof Check; label: string; value: React.ReactNode; sub: string; tone?: 'warn'; action?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface px-3.5 py-3 sm:px-4 sm:py-3.5">
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink-2"><Icon className={cn('size-3.5 shrink-0', tone === 'warn' ? 'text-warn' : 'text-ink-3')} />{label}</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
        <p className="text-[26px] leading-none font-semibold tracking-[-0.02em]">{value}</p>
        {action}
      </div>
      <p className={cn('mt-1.5 text-[12px]', tone === 'warn' ? 'text-warn' : 'text-ink-3')}>{sub}</p>
      {children}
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
  if (!rows.length) return <p className="px-5 py-6 text-[12.5px] text-ink-3">No clients match.</p>;
  const toggle = (id: string) => { const n = new Set(open); if (n.has(id)) n.delete(id); else n.add(id); setOpen(n); };
  return (
    <ul className="divide-y divide-line/70">
      {rows.map((r) => {
        const isOpen = open.has(r.client.id);
        const st = statusLine(r);
        const s = r.docs;
        const ask = s.client.notAsked > 0 || (s.client.total === 0 && !r.docItems.length);
        return (
          <li key={r.client.id}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-2.5">
              <button onClick={() => toggle(r.client.id)} aria-expanded={isOpen} aria-label={`${r.client.name}: ${s.done} of ${s.total} in`} className="flex min-w-[200px] flex-1 items-center gap-2 text-left">
                <ChevronRight className={cn('size-4 shrink-0 text-ink-3 transition-transform', isOpen && 'rotate-90')} />
                <span className="truncate text-[13px] font-medium">{r.client.name}</span>
                <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
                {!!r.tb?.missing && <span className="num shrink-0 rounded-[4px] bg-warn-soft px-1.5 py-px text-[10.5px] font-medium text-warn" title="Accounts in the saldobalanse with a balance but nothing on the list">{r.tb.missing} account{r.tb.missing === 1 ? '' : 's'}</span>}
              </button>
              <span className="flex min-w-0 items-center gap-3 max-sm:w-full max-sm:pl-6">
                <span className="flex w-28 shrink-0 items-center gap-2 sm:w-40">
                  <DocBar items={r.docItems} today={today} className="flex-1" />
                  <span className="num w-11 text-right text-[11.5px] text-ink-3">{s.total ? `${s.done}/${s.total}` : '—'}</span>
                </span>
                <span className={cn('min-w-0 truncate text-[12px] sm:w-44', st.tone)}>{st.text}</span>
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => onOpen(r)}>Year-end</Button>
                {(s.client.total > s.client.done || !r.docItems.length) && <Button size="sm" variant={r.docsDue?.overdue ? 'primary' : 'secondary'} onClick={() => onRequest([r.client.id])}><Mail /> {ask ? 'Ask' : 'Remind'}</Button>}
              </span>
            </div>
            {isOpen && (
              <div className="border-t border-line/60 bg-sunken/25 px-5 py-4 sm:pl-11">
                <DocChecklist season={season} client={r.client} items={r.docItems} onAsk={() => onRequest([r.client.id])} onImport={(tab = 'paste') => onImport(r.client.id, tab)} />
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
  if (!open.length) return <p className="px-5 py-6 text-[12.5px] text-ink-3">{rows.some((r) => r.docItems.length) ? 'Nothing missing here.' : 'No lists yet.'}</p>;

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
    <div className="px-5 py-3">
      {groupDocs([...byDoc.values()]).map((g) => (
        <section key={g.group} aria-label={g.group} className="py-2">
          <h4 className="mb-1 flex items-center gap-2 border-b border-line/70 pb-1 text-[12px] font-semibold text-ink-2">{g.group}
            <span className="num text-[11px] font-normal text-ink-3">{g.items.reduce((n, e) => n + e.who.length, 0)}</span></h4>
          <ul className="divide-y divide-line/50">
            {g.items.map((e) => (
              <li key={e.id} className="py-2">
                <div className="flex flex-wrap items-start gap-x-2.5 gap-y-1">
                  <AccountChip account={e.account} className="mt-px" />
                  <span className="min-w-[180px] flex-1 text-[12.5px] [overflow-wrap:anywhere]">{e.text}</span>
                  <span className={cn('inline-flex h-[18px] shrink-0 items-center rounded-full px-1.5 text-[10.5px] font-medium', e.from === 'client' ? 'bg-info-soft text-info' : 'bg-sunken text-ink-2')}>{WHO_LABEL[e.from]}</span>
                  <span className="num w-16 shrink-0 text-right text-[11.5px] text-ink-3">{e.who.length} client{e.who.length === 1 ? '' : 's'}</span>
                </div>
                <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={`Missing for: ${e.text}`}>
                  {[...e.who].sort((a, b) => a.row.client.name.localeCompare(b.row.client.name)).map((x) => {
                    const since = x.d.requestedOn ? diffDays(today, lastAsked(x.d)!) : null;
                    return (
                      <li key={`${x.row.client.id}-${x.d.id}`} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface pr-2.5 pl-1">
                        <TickBox checked={false} label={`Mark as in: ${x.d.text}, ${x.row.client.name}`} onClick={() => tick(x)} />
                        <button onClick={() => onOpen(x.row)} className="max-w-[13rem] truncate text-[12px] font-medium text-ink-2 hover:text-accent" title={`Open ${x.row.client.name}`}>{x.row.client.name}</button>
                        {x.d.from === 'client' && (
                          <span className={cn('num text-[11px]', since === null ? 'text-ink-3' : since >= 10 ? 'text-warn' : 'text-info')}
                            title={since === null ? 'Not asked for yet' : `Asked ${formatDate(x.d.requestedOn!)}${x.d.remindedOn ? `, reminded ${formatDate(x.d.remindedOn)}` : ''}`}>
                            {since === null ? 'not asked' : `${diffDays(today, x.d.requestedOn!)}d`}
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
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-ok-soft text-ok"><Check className="size-5" /></span>
        <p className="text-[14px] font-semibold">{asked ? `Asked ${asked} client${asked === 1 ? '' : 's'}` : 'Nothing was sent'}</p>
        <p className="max-w-sm text-[12.5px] text-ink-3">Tick the documents off as they arrive. {remind ? `On ${formatDate(by)} a follow-up task reminds you of anything still missing.` : `Clients still missing something after ${formatDate(by)} show as past the deadline.`}</p>
        <Button onClick={onDone}>Close</Button>
      </div>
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
          <Bar done={i} total={clients.length} tone="accent" className="flex-1" />
          <span className="num text-[12px] text-ink-3">{i + 1} of {clients.length}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-semibold">{client.name}</h3>
        {row && <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />}
        {again && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">Reminder</span>}
        {plan.fresh.length > 0 && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-ink">New list: {plan.fresh.length} documents</span>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-3">
          <ul className="flex max-h-60 flex-col gap-0.5 overflow-y-auto rounded-lg border border-line p-1.5">
            {ordered.length ? ordered.map((d) => (
              <li key={d.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-[12.5px] hover:bg-hover">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--c-accent)]" checked={!skip.has(d.id)}
                    onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(d.id); else n.add(d.id); return n; })} />
                  <span className={cn('min-w-0 flex-1', skip.has(d.id) && 'text-ink-3 line-through')}>{d.text}
                    {d.requestedOn && <span className="block text-[11px] text-ink-3">asked {formatDate(lastAsked(d)!)}</span>}
                  </span>
                </label>
              </li>
            )) : <li className="px-2 py-3 text-[12.5px] text-ink-3">Everything the client is to send has arrived.</li>}
          </ul>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">To
            <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.no" />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Deadline
              <Input type="date" value={by} min={today} onChange={(e) => e.target.value && setBy(e.target.value)} className="num w-40" />
            </label>
            <Segmented label="Language" value={lang} onChange={(v) => { setLang(v); setEdited(null); }} options={[{ value: 'nb', label: 'Norsk' }, { value: 'en', label: 'English' }]} />
          </div>
          <Checkbox checked={remind} onChange={setRemind} label={`Remind me on ${formatDate(by)} if anything is still missing`}
            description="A follow-up task, due that day. It is done by itself once everything has come in." />
        </div>
        <div className="flex flex-col gap-2">
          <Input aria-label="Subject" value={mail.subject} onChange={(e) => setEdited({ ...mail, subject: e.target.value })} className="font-medium" />
          <Textarea aria-label="Email" rows={12} value={mail.body} onChange={(e) => setEdited({ ...mail, body: e.target.value })} className="text-[12.5px]" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <Button variant="ghost" onClick={copy}><Copy /> Copy</Button>
        {clients.length > 1 && <Button variant="ghost" onClick={next}><SkipForward /> Skip</Button>}
        <Button variant="primary" className="ml-auto" loading={busy} disabled={!chosen.length} onClick={() => void send()}>
          <Mail /> Open email{clients.length > 1 && i + 1 < clients.length ? <> &amp; next <ArrowRight /></> : ''}
        </Button>
      </div>
    </div>
  );
}
