// Every client against every step: one look shows who is where. A cell opens the step: its date, the tasks it
// follows, and its state when you want to set it yourself.
import { useMemo, useState } from 'react';
import { ArrowDownUp, CalendarCheck2, CircleCheckBig, CheckCircle2, FileWarning, Hourglass, ListTodo, Mail, SearchX, Users } from 'lucide-react';
import { useUI } from '../ui-state';
import { isISODate, isoWeek, type ISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { STATUS_LABEL } from '../../lib/labels';
import { PHONE } from '../../lib/media';
import type { Client } from '../../lib/types';
import { defaultHours, MILESTONE, type FocusItem, type MilestoneKey, type MilestoneState, type MilestoneView } from '../../lib/yearEnd';
import { ClientAvatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Chips, Input, SearchInput, Segmented } from '../../ui/field';
import { Bar, Ring } from '../../ui/meter';
import { Menu, MenuLabel, MenuRadio, Popover, useClosePanel } from '../../ui/overlay';
import { EmptyState, QuietLine } from '../../ui/states';
import { ANY_PROFILE, dayMonth, daysText, DueLine, FormPill, MoreRow, Panel, pct, RISK_LABEL, STATE_LABEL, StateMark, StepDot, urgency } from './bits';
import type { Season, SeasonRow } from './useSeason';
import { byName } from '../../lib/names';

type Filter = 'all' | 'late' | 'watch' | 'ready' | 'todo' | 'done';
type Sort = 'risk' | 'name' | 'progress';
type View = 'table' | 'cards';
const VIEW_KEY = 'ledger-year-end-clients';
/** The layout you chose, or what suits the screen: ten columns of steps don't fit a phone. */
const readView = (): View => {
  try { const v = localStorage.getItem(VIEW_KEY); if (v === 'cards' || v === 'table') return v; } catch { /* not remembered */ }
  return window.matchMedia(PHONE).matches ? 'cards' : 'table';
};

const SORTS: { value: Sort; label: string }[] = [{ value: 'risk', label: 'Most at risk' }, { value: 'name', label: 'Name' }, { value: 'progress', label: 'Most done' }];
const RISK_TEXT = { ok: 'text-ink-3', watch: 'font-medium text-warn', late: 'font-medium text-danger' } as const;
const NEAR_TEXT = { overdue: 'font-medium text-danger', soon: 'text-warn', later: 'text-ink-3' } as const;

export function Matrix({ season, highlight, onPick, onClear, onOpen }: {
  season: Season;
  /** The step the list is sorted by: who still has it left comes first. */
  highlight: MilestoneKey | null; onPick: (key: MilestoneKey) => void; onClear: () => void; onOpen: (c: Client) => void;
}) {
  const { rows, summary } = season;
  const ready = useMemo(() => new Set(season.queue.filter((x) => x.ready).map((x) => x.clientId)), [season.queue]);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('risk');
  const [q, setQ] = useState('');
  const [view, setViewState] = useState<View>(readView);
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* the choice just isn't remembered */ } };
  const keys = summary.map((s) => s.key);
  const counts: Record<Filter, number> = {
    all: rows.length, late: rows.filter((r) => r.risk.level === 'late').length, watch: rows.filter((r) => r.risk.level === 'watch').length, ready: ready.size,
    todo: rows.filter((r) => r.progress.done === 0).length, done: rows.filter((r) => r.progress.total > 0 && r.progress.done === r.progress.total).length,
  };
  const shown = useMemo(() => {
    const rank = { late: 0, watch: 1, ok: 2 };
    const list = rows.filter((r) => {
      if (q && !r.client.name.toLowerCase().includes(q.toLowerCase())) return false;
      if (filter === 'late') return r.risk.level === 'late';
      if (filter === 'watch') return r.risk.level === 'watch';
      if (filter === 'ready') return ready.has(r.client.id);
      if (filter === 'todo') return r.progress.done === 0;
      if (filter === 'done') return r.progress.total > 0 && r.progress.done === r.progress.total;
      return true;
    });
    const byKey = (r: SeasonRow) => {
      const v = highlight && r.views.find((x) => x.key === highlight);
      return !v ? 3 : v.state === 'done' || v.state === 'na' ? 2 : v.overdue ? 0 : 1;
    };
    return list.sort((a, b) => (highlight ? byKey(a) - byKey(b) : 0)
      || (sort === 'risk' ? rank[a.risk.level] - rank[b.risk.level] || a.progress.ratio - b.progress.ratio : sort === 'progress' ? b.progress.ratio - a.progress.ratio : 0)
      || byName(a.client, b.client));
  }, [rows, filter, sort, q, highlight, ready]);

  const FILTERS: { value: Filter; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'late', label: 'Late' }, { value: 'watch', label: 'Watch' }, { value: 'ready', label: 'Ready to start' }, { value: 'todo', label: 'Not started' }, { value: 'done', label: 'Finished' }];

  return (
    <section aria-label="Clients and steps" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 print:hidden">
        <Chips label="Show" value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ ...f, count: counts[f.value] }))} className="max-sm:-mx-4 max-sm:px-4" />
        <div className="flex items-center gap-2 max-sm:w-full sm:ml-auto">
          <SearchInput value={q} onChange={setQ} label="Find a client" className="min-w-0 flex-1 sm:w-48" />
          <Menu align="end" trigger={<Button variant="ghost"><ArrowDownUp /> <span className="max-sm:sr-only">{SORTS.find((x) => x.value === sort)!.label}</span></Button>}>
            <MenuLabel>Order</MenuLabel>
            <MenuRadio value={sort} onChange={setSort} options={SORTS} />
          </Menu>
          <Segmented label="Layout" value={view} onChange={setView} options={[{ value: 'table', label: 'Table' }, { value: 'cards', label: 'Cards' }]} />
        </div>
      </div>
      {highlight && (
        <p className="text-small text-ink-2">
          Sorted by who still has <span className="font-medium text-ink" lang="nb">{MILESTONE[highlight].short}</span> left.{' '}
          <button className="font-medium text-accent hover:underline" onClick={onClear}>Clear</button>
        </p>
      )}
      {shown.length && view === 'cards' ? (
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(264px,1fr))]">
          {shown.map((r) => <li key={r.client.id}><ClientCard row={r} highlight={highlight} onOpen={() => onOpen(r.client)} /></li>)}
        </ul>
      ) : shown.length ? (
        <Card>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse">
              <thead>
                <tr className="border-b border-line">
                  <th className="sticky left-0 z-10 bg-surface pt-2 pr-3 pb-2.5 pl-[18px] text-left align-bottom text-caption font-medium text-ink-3">Client</th>
                  {keys.map((k) => {
                    const s = summary.find((x) => x.key === k)!;
                    return (
                      <th key={k} aria-sort={highlight === k ? 'descending' : undefined} className={cn('p-0.5 font-normal', highlight === k && 'bg-accent-soft')}>
                        <button onClick={() => onPick(k)} title={`${MILESTONE[k].hint({ ...ANY_PROFILE, audited: true })} Press to see who has it left first.`}
                          className="group/step flex w-full flex-col items-center rounded-md px-1.5 pt-2 pb-2 transition-colors hover:bg-hover focus-visible:-outline-offset-2">
                          <span className="text-caption leading-tight font-medium whitespace-nowrap text-ink-2 group-hover/step:text-ink" lang="nb">{MILESTONE[k].short}</span>
                          <span className="num mt-0.5 text-micro whitespace-nowrap text-ink-3">{dayMonth(s.date)}</span>
                          <Bar value={s.done} total={s.total} tone={s.overdue ? 'danger' : 'ok'} className="mt-1.5 !h-[3px] w-10" />
                          <span className="sr-only">{s.done} of {s.total} done</span>
                        </button>
                      </th>
                    );
                  })}
                  <th className="pt-2 pr-[18px] pb-2.5 pl-3 text-left align-bottom text-caption font-medium text-ink-3">Next</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.client.id} className="group border-b border-line/70 last:border-0 hover:bg-hover/60">
                    <td className="sticky left-0 z-10 bg-surface py-2 pr-3 pl-[18px] group-hover:bg-[color-mix(in_srgb,var(--c-hover)_60%,var(--c-surface))]">
                      <button onClick={() => onOpen(r.client)} className="flex w-full items-center gap-3 text-left max-sm:w-[158px] sm:min-w-[232px]">
                        <ClientAvatar id={r.client.id} name={r.client.name} size="md" className="max-sm:hidden" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-body font-medium text-ink group-hover:text-accent">{r.client.name}</span>
                            <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
                          </span>
                          <span className="mt-1 flex items-center gap-2 text-caption">
                            <Bar value={r.progress.done} total={r.progress.total} tone="ok" label={`${r.progress.done} of ${r.progress.total}`} className="!h-1 w-14" />
                            <span aria-hidden className="num text-ink-3">{r.progress.done}/{r.progress.total}</span>
                            {r.risk.level !== 'ok' && <span className={RISK_TEXT[r.risk.level]}>{RISK_LABEL[r.risk.level]}</span>}
                          </span>
                        </span>
                      </button>
                    </td>
                    {keys.map((k) => {
                      const v = r.views.find((x) => x.key === k);
                      return (
                        <td key={k} className={cn('px-1 py-1.5 text-center', highlight === k && 'bg-accent-soft/50')}>
                          {v ? <StepCell season={season} client={r.client} view={v} prevOn={r.prev?.views.find((x) => x.key === k)?.doneOn ?? null} /> : <span className="text-caption text-ink-3/50" aria-label="Doesn’t apply">·</span>}
                        </td>
                      );
                    })}
                    <td className="py-2 pr-[18px] pl-3">
                      {r.next ? (
                        <span className="flex min-w-[104px] flex-col">
                          <span className="truncate text-small text-ink-2" lang="nb">{r.next.def.short}</span>
                          <span className={cn('num text-caption', NEAR_TEXT[urgency(r.next)])}>{daysText(r.next.daysLeft)}</span>
                        </span>
                      ) : <Finished />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : <Card><EmptyState compact icon={q ? SearchX : Users} title="No clients here" body={q ? 'Nothing matches that name.' : 'No clients match this filter.'} /></Card>}
    </section>
  );
}

const Finished = () => <span className="inline-flex items-center gap-1.5 text-small font-medium text-ok"><CheckCircle2 className="size-3.5" /> Finished</span>;

/** A client as a card: how far, each step as a dot, the next step, and the planned week, documents and hours. */
function ClientCard({ row: r, highlight, onOpen }: { row: SeasonRow; highlight: MilestoneKey | null; onOpen: () => void }) {
  const hv = highlight ? r.views.find((v) => v.key === highlight) : undefined;
  const hours = r.data.estHours ?? defaultHours(r.data.profile);
  const facts = [
    { label: 'Planned', value: r.data.plannedWeek ? `Week ${isoWeek(r.data.plannedWeek).week}` : '—' },
    { label: 'Documents', value: r.docs.total ? `${r.docs.done}/${r.docs.total}` : '—' },
    { label: 'Hours', value: String(hours) },
  ];
  return (
    <button onClick={onOpen} aria-label={`${r.client.name}: ${r.progress.done} of ${r.progress.total} steps, ${RISK_LABEL[r.risk.level]}`}
      className={cn('group flex h-full w-full flex-col rounded-xl border bg-surface p-4 text-left shadow-card transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-soft',
        hv && hv.state !== 'done' && hv.state !== 'na' ? 'border-accent/50 ring-3 ring-accent/10' : 'border-line')}>
      <span className="flex w-full items-center gap-3">
        <ClientAvatar id={r.client.id} name={r.client.name} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-semibold group-hover:text-accent">{r.client.name}</span>
          <span className="mt-0.5 flex items-center gap-2 text-caption">
            <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
            <span className={RISK_TEXT[r.risk.level]}>{RISK_LABEL[r.risk.level]}</span>
          </span>
        </span>
        <Ring value={r.progress.done} total={r.progress.total} size={40} stroke={4}><span className="num text-micro font-semibold">{pct(r.progress.ratio)}</span></Ring>
      </span>
      <span className="mt-3.5 flex flex-wrap items-center gap-1.5" aria-hidden>{r.views.filter((v) => v.state !== 'na').map((v) => <StepDot key={v.key} view={v} />)}</span>
      <span className="mt-3 flex w-full items-baseline justify-between gap-3 text-small">
        {r.next ? <>
          <span className="min-w-0 truncate text-ink-3">Next <span className="ml-1 font-medium text-ink" lang="nb">{r.next.def.short}</span></span>
          <span className={cn('num shrink-0', NEAR_TEXT[urgency(r.next)])}>{daysText(r.next.daysLeft)}</span>
        </> : <Finished />}
      </span>
      <span className="mt-3.5 grid w-full grid-cols-3 gap-2 border-t border-line pt-3">
        {facts.map((f) => <span key={f.label} className="min-w-0"><span className="block text-micro text-ink-3">{f.label}</span><span className={cn('num mt-px block truncate text-small', f.value === '—' ? 'text-ink-3' : 'text-ink')}>{f.value}</span></span>)}
      </span>
    </button>
  );
}

/** One step for one client, as a mark that opens the step. */
function StepCell({ season, client, view, prevOn }: { season: Season; client: Client; view: MilestoneView; prevOn: ISODate | null }) {
  const label = `${view.label}: ${STATE_LABEL[view.state]}${view.overdue ? ', overdue' : ''}`;
  return (
    <Popover label={`${view.label}, ${client.name}`} trigger={
      <button aria-label={`${client.name}, ${label}`} title={label} className="mx-auto flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-ink/[0.07] data-[state=open]:bg-ink/[0.07]">
        <StateMark view={view} />
      </button>
    }>
      <div className="w-[304px] p-4"><StepEditor season={season} client={client} view={view} prevOn={prevOn} /></div>
    </Popover>
  );
}

const STATES: MilestoneState[] = ['todo', 'doing', 'done', 'na'];

/** A step: its date and rule, what its state follows, and setting it by hand. */
export function StepEditor({ season, client, view, prevOn, compact }: { season: Season; client: Client; view: MilestoneView; prevOn: ISODate | null; compact?: boolean }) {
  const ui = useUI();
  const closePanel = useClosePanel();
  const { today } = season;
  const startedOn = season.rows.find((r) => r.client.id === client.id)?.data.startedOn ?? null;
  const set = (patch: { state?: MilestoneState | null; on?: ISODate | null; due?: ISODate | null; note?: string }) => season.update(client, (d) => {
    const cur = { ...(d.milestones[view.key] ?? {}) };
    if (patch.state === null) { delete cur.state; delete cur.on; }
    else if (patch.state) { cur.state = patch.state; cur.on = patch.state === 'done' ? cur.on ?? today : null; }
    if (patch.on !== undefined) cur.on = patch.on;
    if (patch.due !== undefined) cur.due = patch.due;
    if (patch.note !== undefined) cur.note = patch.note;
    return { ...d, milestones: { ...d.milestones, [view.key]: cur } };
  });
  const source = view.source === 'tasks' ? `Follows ${view.tasks.length === 1 ? 'its task' : `its ${view.tasks.length} tasks`}`
    : view.source === 'documents' ? 'Follows the season’s documents'
      : view.source === 'checklist' ? 'Follows the reconciliation and entries checklist'
        : view.source === 'registry' ? 'Enhetsregisteret shows the accounts as filed'
        : view.source === 'manual' ? 'Set by hand'
          : view.source === 'started' ? `Started ${startedOn ? formatDate(startedOn) : ''}; done when the reconciliation and entries checklist is`
          : 'No task follows this step yet';
  return (
    <div className="flex flex-col gap-3">
      {!compact && (
        <div>
          <p className="text-title leading-snug font-semibold" lang="nb">{view.label}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-small text-ink-3">
            <span>{view.def.kind === 'deadline' ? 'Deadline' : 'Your target'}</span><span aria-hidden>·</span><DueLine view={view} />
            {(view.state === 'todo' || view.state === 'doing') && <><span aria-hidden>·</span><span className={cn(view.overdue ? 'text-danger' : '')}>{daysText(view.daysLeft)}</span></>}
          </p>
          <p className="mt-1.5 text-small leading-relaxed text-ink-2">{view.def.hint(season.rows.find((r) => r.client.id === client.id)?.data.profile ?? { form: 'AS', audited: false, employees: false, vat: false, inventory: false, projects: false, car: false })}</p>
        </div>
      )}
      <div>
        <Segmented label="State" value={view.state} onChange={(v) => void set({ state: v })} options={STATES.map((x) => ({ value: x, label: x === 'na' ? 'N/A' : STATE_LABEL[x] }))} />
        <p className="mt-2 flex items-baseline justify-between gap-3 text-caption text-ink-3">
          <span>{source}</span>
          {view.source === 'manual' && <button className="shrink-0 font-medium text-accent hover:underline" onClick={() => void set({ state: null })}>Follow tasks again</button>}
          {view.source === 'started' && <button className="shrink-0 font-medium text-accent hover:underline" onClick={() => void season.update(client, (d) => ({ ...d, startedOn: null }))}>Not started after all</button>}
        </p>
      </div>
      {view.state === 'done' && (
        <label className="flex items-center justify-between gap-2 text-small text-ink-2">
          Done on
          {view.source === 'manual'
            ? <Input type="date" value={view.doneOn ?? ''} max={today} onChange={(e) => isISODate(e.target.value) && void set({ on: e.target.value })} className="num !w-36" />
            : <span className="num">{view.doneOn ? formatDate(view.doneOn) : '—'}</span>}
        </label>
      )}
      {view.tasks.length > 0 && (
        <ul className="flex flex-col gap-1">
          {view.tasks.map((t) => (
            <li key={t.id}>
              <button onClick={() => { closePanel(); ui.openTask(t.id); }} className="flex w-full items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-left text-small transition-colors hover:border-line-strong hover:bg-hover">
                <ListTodo className="size-3.5 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className={cn('shrink-0 text-caption', t.status === 'done' ? 'text-ok' : 'text-ink-3')}>{STATUS_LABEL[t.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <details className="group/own text-small">
        <summary className="cursor-pointer list-none text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5"><CalendarCheck2 className="size-3.5" /> {view.due.overridden ? 'Own date for this client' : 'Different date for this client?'}</span>
        </summary>
        <div className="mt-2 flex items-center gap-2">
          <Input type="date" aria-label="Own date" value={view.due.overridden ? view.due.date : ''} onChange={(e) => isISODate(e.target.value) && void set({ due: e.target.value })} className="num !w-36" />
          {view.due.overridden && <Button variant="ghost" onClick={() => void set({ due: null })}>Reset</Button>}
        </div>
        <p className="mt-1 text-caption text-ink-3">For an extension, or a client with its own deadline.</p>
      </details>
      {prevOn && <p className="flex items-center gap-1.5 text-caption text-ink-3"><Hourglass className="size-3.5" /> Last year: done {formatDate(prevOn)}</p>}
    </div>
  );
}

/** How a focus item reads: what to do, a line under it, and the button's word. Shared with the Home widget and the wall. */
export function describeFocus(f: FocusItem, clientName: (id: string) => string): { tone: 'danger' | 'warn' | 'accent' | 'neutral'; icon: typeof Users; title: string; sub: string; action: string } {
  const name = f.clientIds.length === 1 ? clientName(f.clientIds[0]) : '';
  const step = f.key ? MILESTONE[f.key].short : '';
  switch (f.kind) {
    case 'overdue': return { tone: 'danger', icon: FileWarning, title: `${step}: ${name}`, sub: `${f.days} day${f.days === 1 ? '' : 's'} past ${MILESTONE[f.key!].kind === 'deadline' ? 'the deadline' : 'your target'}`, action: 'Open' };
    case 'due': return { tone: f.days <= 7 ? 'warn' : 'neutral', icon: Hourglass, title: `${step}: ${name}`, sub: `Due ${daysText(f.days)}`, action: 'Open' };
    case 'request': return { tone: 'accent', icon: Mail, title: f.clientIds.length === 1 ? `Ask ${name} for the year-end documents` : `Ask ${f.clientIds.length} clients for their year-end documents`, sub: 'A list for each client, from its profile', action: 'Request' };
    case 'remind': return { tone: 'warn', icon: Hourglass, title: `Documents from ${name}`, sub: `${f.days} day${f.days === 1 ? '' : 's'} past the deadline`, action: 'Remind' };
    case 'week': return { tone: 'accent', icon: CalendarCheck2, title: `${name} is planned for this week`, sub: 'Closing the books', action: 'Open' };
    case 'gf': return { tone: 'neutral', icon: Users, title: `Set the general meeting for ${name}`, sub: `Approval due ${daysText(f.days)}`, action: 'Open' };
    case 'plan': return { tone: 'neutral', icon: CalendarCheck2, title: `${f.clientIds.length} client${f.clientIds.length === 1 ? ' has' : 's have'} no week planned`, sub: 'Ledger can spread them over the weeks you have', action: 'Plan' };
  }
}

export const FOCUS_TONE: Record<string, string> = { danger: 'text-danger', warn: 'text-warn', accent: 'text-accent', neutral: 'text-ink-3' };

/** What needs you now, most urgent first. */
export function FocusList({ season, clientName, onOpen, onRequest, onPlan, limit = 6 }: {
  season: Season; clientName: (id: string) => string; onOpen: (id: string) => void; onRequest: (ids: string[]) => void; onPlan: () => void; limit?: number;
}) {
  const [all, setAll] = useState(false);
  const items = season.focus;
  const shown = all ? items : items.slice(0, limit);
  const line = (f: FocusItem) => ({
    ...describeFocus(f, clientName),
    run: f.kind === 'plan' ? onPlan : f.kind === 'request' || f.kind === 'remind' ? () => onRequest(f.clientIds) : () => onOpen(f.clientIds[0]),
  });
  return (
    <Panel title="Needs you now" count={items.length || undefined} flush>
      {items.length ? (
        <ul className="divide-y divide-line/70">
          {shown.map((f, i) => {
            const l = line(f);
            const Icon = l.icon;
            return (
              <li key={`${f.kind}-${f.key ?? ''}-${f.clientIds.join()}-${i}`} className="flex items-center gap-3.5 px-[18px] py-2.5 transition-colors hover:bg-hover/60">
                <Icon className={cn('size-[18px] shrink-0', FOCUS_TONE[l.tone])} strokeWidth={1.9} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium">{l.title}</span>
                  <span className={cn('block truncate text-small', l.tone === 'danger' ? 'text-danger' : 'text-ink-3')}>{l.sub}</span>
                </span>
                <Button size="sm" onClick={l.run}>{l.action}</Button>
              </li>
            );
          })}
          {items.length > limit && <li><MoreRow open={all} onToggle={() => setAll(!all)}>Show all {items.length}</MoreRow></li>}
        </ul>
      ) : <QuietLine icon={CircleCheckBig} good>Nothing needs you right now.</QuietLine>}
    </Panel>
  );
}
