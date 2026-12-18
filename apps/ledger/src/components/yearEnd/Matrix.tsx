// Every client against every step: one look shows who is where. A cell opens the step: its date, the tasks it
// follows, and its state when you want to set it yourself.
import { useMemo, useState } from 'react';
import { ArrowDownUp, CalendarCheck2, CheckCircle2, FileText, FileWarning, Hourglass, LayoutGrid, ListTodo, Rows3, Search, Timer, Users } from 'lucide-react';
import { useUI } from '../ui-state';
import { isISODate, isoWeek, type ISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { STATUS_LABEL } from '../../lib/labels';
import type { Client } from '../../lib/types';
import { defaultHours, MILESTONE, type FocusItem, type MilestoneKey, type MilestoneState, type MilestoneView } from '../../lib/yearEnd';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Input } from '../../ui/field';
import { Popover } from '../../ui/overlay';
import { EmptyState } from '../../ui/states';
import { ANY_PROFILE, Bar, dayMonth, daysText, DueLine, FormPill, pct, ProgressRing, RISK_LABEL, RiskDot, STATE_LABEL, StateMark, StepDot, urgency } from './bits';
import type { Season, SeasonRow } from './useSeason';

type Filter = 'all' | 'late' | 'watch' | 'ready' | 'todo' | 'done';
type Sort = 'risk' | 'name' | 'progress';
type View = 'table' | 'cards';
const VIEW_KEY = 'ledger-year-end-clients';
const readView = (): View => { try { return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'table'; } catch { return 'table'; } };

export function Matrix({ season, highlight, onOpen }: { season: Season; highlight: MilestoneKey | null; onOpen: (c: Client) => void }) {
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
      || a.client.name.localeCompare(b.client.name));
  }, [rows, filter, sort, q, highlight, ready]);

  const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'late', label: 'Late' }, { id: 'watch', label: 'Watch' }, { id: 'ready', label: 'Ready to start' }, { id: 'todo', label: 'Not started' }, { id: 'done', label: 'Finished' }];

  return (
    <section className="overflow-clip rounded-2xl border border-line bg-surface" aria-label="Clients and steps">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button key={f.id} role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}
              className={cn('h-7 rounded-full px-2.5 text-[12px] font-medium transition-colors', filter === f.id ? 'bg-ink text-canvas' : 'text-ink-2 hover:bg-hover')}>
              {f.label} <span className={cn('num', filter === f.id ? 'opacity-70' : 'text-ink-3')}>{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a client" aria-label="Find a client" className="h-7 w-40 pl-7 text-[12.5px]" />
          </div>
          <Button size="sm" variant="ghost" title="Change the order" onClick={() => setSort(sort === 'risk' ? 'name' : sort === 'name' ? 'progress' : 'risk')}>
            <ArrowDownUp /> {sort === 'risk' ? 'Most at risk' : sort === 'name' ? 'Name' : 'Most done'}
          </Button>
          <div role="radiogroup" aria-label="Layout" className="flex rounded-lg bg-sunken p-0.5">
            {([['table', Rows3, 'Table'], ['cards', LayoutGrid, 'Cards']] as const).map(([v, Icon, label]) => (
              <button key={v} role="radio" aria-checked={view === v} aria-label={label} title={label} onClick={() => setView(v)}
                className={cn('flex h-6 w-7 items-center justify-center rounded-md transition-colors', view === v ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink')}>
                <Icon className="size-3.5" />
              </button>
            ))}
          </div>
        </div>
      </div>
      {shown.length && view === 'cards' ? (
        <ul className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fill,minmax(270px,1fr))]">
          {shown.map((r, i) => <li key={r.client.id} className="animate-rise-in" style={{ animationDelay: `${Math.min(i, 12) * 18}ms` }}><ClientCard row={r} highlight={highlight} onOpen={() => onOpen(r.client)} /></li>)}
        </ul>
      ) : shown.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="border-b border-line">
                <th className="sticky left-0 z-10 bg-surface py-2 pr-3 pl-4 text-left text-[11.5px] font-medium text-ink-3">Client</th>
                {keys.map((k) => {
                  const s = summary.find((x) => x.key === k)!;
                  return (
                    <th key={k} className={cn('px-1 py-2 text-center align-bottom', highlight === k && 'bg-accent-soft')}>
                      <span className="block text-[11px] leading-tight font-medium whitespace-nowrap text-ink-2" title={MILESTONE[k].hint({ ...ANY_PROFILE, audited: true })}>{MILESTONE[k].short}</span>
                      <span className="num block text-[10.5px] whitespace-nowrap text-ink-3">{dayMonth(s.date)}</span>
                      <span className={cn('num block text-[10.5px] whitespace-nowrap', s.done === s.total ? 'text-ok' : s.overdue ? 'text-danger' : 'text-ink-3')}>{s.done}/{s.total}</span>
                    </th>
                  );
                })}
                <th className="py-2 pr-4 pl-2 text-left text-[11.5px] font-medium text-ink-3">Next</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.client.id} className="group border-b border-line/70 last:border-0 hover:bg-hover/40">
                  <td className="sticky left-0 z-10 bg-surface py-1.5 pr-3 pl-4 group-hover:bg-[color-mix(in_srgb,var(--c-hover)_40%,var(--c-surface))]">
                    <button onClick={() => onOpen(r.client)} className="flex w-full min-w-[210px] items-center gap-2 text-left">
                      <RiskDot level={r.risk.level} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium text-ink group-hover:text-accent">{r.client.name}</span>
                          <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
                        </span>
                        <span className="mt-1 flex items-center gap-2">
                          <Bar done={r.progress.done} total={r.progress.total} className="w-20" />
                          <span className="num text-[10.5px] text-ink-3">{r.progress.done}/{r.progress.total}</span>
                        </span>
                      </span>
                    </button>
                  </td>
                  {keys.map((k) => {
                    const v = r.views.find((x) => x.key === k);
                    return (
                      <td key={k} className={cn('px-1 py-1.5 text-center', highlight === k && 'bg-accent-soft/50')}>
                        {v ? <StepCell season={season} client={r.client} view={v} prevOn={r.prev?.views.find((x) => x.key === k)?.doneOn ?? null} /> : <span className="text-[11px] text-ink-3/50" aria-label="Doesn’t apply">·</span>}
                      </td>
                    );
                  })}
                  <td className="py-1.5 pr-4 pl-2">
                    {r.next ? (
                      <span className="flex min-w-[150px] flex-col">
                        <span className="truncate text-[12px] text-ink-2">{r.next.def.short}</span>
                        <span className={cn('num text-[11px]', urgency(r.next) === 'overdue' ? 'text-danger' : urgency(r.next) === 'soon' ? 'text-warn' : 'text-ink-3')}>{daysText(r.next.daysLeft)}</span>
                      </span>
                    ) : <span className="inline-flex items-center gap-1 text-[12px] font-medium text-ok"><CheckCircle2 className="size-3.5" /> Finished</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState compact icon={Users} title="No clients here" body={q ? 'Nothing matches that name.' : 'No clients match this filter.'} />}
    </section>
  );
}

const RISK_EDGE = { ok: 'bg-ok', watch: 'bg-warn', late: 'bg-danger' };

/** A client as a card: risk, how far, each step as a dot, the next step, the planned week, documents and hours. */
function ClientCard({ row: r, highlight, onOpen }: { row: SeasonRow; highlight: MilestoneKey | null; onOpen: () => void }) {
  const finished = !r.next;
  const hv = highlight ? r.views.find((v) => v.key === highlight) : undefined;
  const hours = r.data.estHours ?? defaultHours(r.data.profile);
  return (
    <button onClick={onOpen} aria-label={`${r.client.name}: ${r.progress.done} of ${r.progress.total} steps, ${RISK_LABEL[r.risk.level]}`}
      className={cn('group relative flex h-full w-full flex-col gap-3 overflow-hidden rounded-xl border bg-surface p-4 pl-5 text-left transition-[border-color,box-shadow,transform] hover:-translate-y-px hover:border-line-strong hover:shadow-pop',
        hv && hv.state !== 'done' && hv.state !== 'na' ? 'border-accent/50 ring-2 ring-accent-soft' : 'border-line')}>
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1', RISK_EDGE[r.risk.level])} />
      <span className="flex items-start gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold group-hover:text-accent">{r.client.name}</span>
          <span className="mt-1 flex items-center gap-1.5 text-[11.5px] text-ink-3">
            <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
            <RiskDot level={r.risk.level} /> {RISK_LABEL[r.risk.level]}
          </span>
        </span>
        <ProgressRing ratio={r.progress.ratio} size={44} stroke={5}><span className="num text-[10.5px] font-semibold">{pct(r.progress.ratio)}</span></ProgressRing>
      </span>
      <span className="flex flex-wrap items-center gap-1" aria-hidden>{r.views.filter((v) => v.state !== 'na').map((v) => <StepDot key={v.key} view={v} />)}</span>
      <span className="min-h-[34px] text-[12px]">
        {finished ? <span className="inline-flex items-center gap-1 font-medium text-ok"><CheckCircle2 className="size-3.5" /> Finished</span> : <>
          <span className="block truncate text-ink-2">Next: <span className="font-medium text-ink" lang="nb">{r.next!.def.short}</span></span>
          <span className={cn('num block', urgency(r.next!) === 'overdue' ? 'text-danger' : urgency(r.next!) === 'soon' ? 'text-warn' : 'text-ink-3')}>{dayMonth(r.next!.due.date)} · {daysText(r.next!.daysLeft)}</span>
        </>}
      </span>
      <span className="mt-auto grid grid-cols-3 gap-1.5 border-t border-line pt-2.5 text-[11px] text-ink-3">
        <span className="flex items-center gap-1" title="Planned week for closing the books"><CalendarCheck2 className="size-3.5" /><span className="num">{r.data.plannedWeek ? `W${isoWeek(r.data.plannedWeek).week}` : '—'}</span></span>
        <span className="flex items-center gap-1" title="Documents received"><FileText className="size-3.5" /><span className="num">{r.docs.total ? `${r.docs.done}/${r.docs.total}` : '—'}</span></span>
        <span className="flex items-center justify-end gap-1" title="Estimated hours"><Timer className="size-3.5" /><span className="num">{hours} h</span></span>
      </span>
    </button>
  );
}

/** One step for one client, as a mark that opens the step. */
function StepCell({ season, client, view, prevOn }: { season: Season; client: Client; view: MilestoneView; prevOn: ISODate | null }) {
  const label = `${view.label}: ${STATE_LABEL[view.state]}${view.overdue ? ', overdue' : ''}`;
  return (
    <Popover trigger={
      <button aria-label={`${client.name}, ${label}`} title={label} className="mx-auto flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-sunken">
        <StateMark view={view} />
      </button>
    }>
      <div className="w-[300px] p-3.5"><StepEditor season={season} client={client} view={view} prevOn={prevOn} /></div>
    </Popover>
  );
}

const STATES: MilestoneState[] = ['todo', 'doing', 'done', 'na'];

/** A step: its date and rule, what its state follows, and setting it by hand. */
export function StepEditor({ season, client, view, prevOn, compact }: { season: Season; client: Client; view: MilestoneView; prevOn: ISODate | null; compact?: boolean }) {
  const ui = useUI();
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
    <div className="flex flex-col gap-2.5">
      {!compact && (
        <div>
          <p className="text-[13px] leading-snug font-semibold">{view.label}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-3">
            <span>{view.def.kind === 'deadline' ? 'Deadline' : 'Your target'}</span><span aria-hidden>·</span><DueLine view={view} />
            {(view.state === 'todo' || view.state === 'doing') && <><span aria-hidden>·</span><span className={cn(view.overdue ? 'text-danger' : '')}>{daysText(view.daysLeft)}</span></>}
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-ink-2">{view.def.hint(season.rows.find((r) => r.client.id === client.id)?.data.profile ?? { form: 'AS', audited: false, employees: false, vat: false, inventory: false, projects: false, car: false })}</p>
        </div>
      )}
      <div>
        <div role="radiogroup" aria-label="State" className="grid grid-cols-4 gap-1 rounded-lg bg-sunken p-0.5">
          {STATES.map((s) => (
            <button key={s} role="radio" aria-checked={view.state === s} onClick={() => void set({ state: s })}
              className={cn('h-7 rounded-md text-[11.5px] font-medium transition-colors', view.state === s ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink')}>
              {s === 'na' ? 'N/A' : STATE_LABEL[s]}
            </button>
          ))}
        </div>
        <p className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px] text-ink-3">
          <span>{source}</span>
          {view.source === 'manual' && <button className="font-medium text-accent hover:underline" onClick={() => void set({ state: null })}>Follow tasks again</button>}
          {view.source === 'started' && <button className="shrink-0 font-medium text-accent hover:underline" onClick={() => void season.update(client, (d) => ({ ...d, startedOn: null }))}>Not started after all</button>}
        </p>
      </div>
      {view.state === 'done' && (
        <label className="flex items-center justify-between gap-2 text-[12px] text-ink-2">
          Done on
          {view.source === 'manual'
            ? <input type="date" value={view.doneOn ?? ''} max={today} onChange={(e) => isISODate(e.target.value) && void set({ on: e.target.value })} className="num h-7 rounded-md border border-line-strong bg-surface px-1.5 text-[12px]" />
            : <span className="num">{view.doneOn ? formatDate(view.doneOn) : '—'}</span>}
        </label>
      )}
      {view.tasks.length > 0 && (
        <ul className="flex flex-col gap-1">
          {view.tasks.map((t) => (
            <li key={t.id}>
              <button onClick={() => ui.openTask(t.id)} className="flex w-full items-center gap-2 rounded-md bg-sunken/70 px-2 py-1.5 text-left text-[12px] hover:bg-hover">
                <ListTodo className="size-3.5 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className={cn('shrink-0 text-[11px]', t.status === 'done' ? 'text-ok' : 'text-ink-3')}>{STATUS_LABEL[t.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <details className="group/own text-[12px]">
        <summary className="cursor-pointer list-none text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5"><CalendarCheck2 className="size-3.5" /> {view.due.overridden ? 'Own date for this client' : 'Different date for this client?'}</span>
        </summary>
        <div className="mt-2 flex items-center gap-2">
          <input type="date" aria-label="Own date" value={view.due.overridden ? view.due.date : ''} onChange={(e) => isISODate(e.target.value) && void set({ due: e.target.value })}
            className="num h-7 flex-1 rounded-md border border-line-strong bg-surface px-1.5 text-[12px]" />
          {view.due.overridden && <Button size="sm" variant="ghost" onClick={() => void set({ due: null })}>Reset</Button>}
        </div>
        <p className="mt-1 text-[11px] text-ink-3">For an extension, or a client with its own deadline.</p>
      </details>
      {prevOn && <p className="flex items-center gap-1.5 text-[11.5px] text-ink-3"><Hourglass className="size-3.5" /> Last year: done {formatDate(prevOn)}</p>}
    </div>
  );
}

/** What needs you now, most urgent first. */
/** How a focus item reads: what to do, a line under it, and the button's word. Shared with the Home widget. */
export function describeFocus(f: FocusItem, clientName: (id: string) => string): { tone: 'danger' | 'warn' | 'accent' | 'neutral'; icon: typeof Users; title: string; sub: string; action: string } {
  const name = f.clientIds.length === 1 ? clientName(f.clientIds[0]) : '';
  const step = f.key ? MILESTONE[f.key].short : '';
  switch (f.kind) {
    case 'overdue': return { tone: 'danger', icon: FileWarning, title: `${step}: ${name}`, sub: `${f.days} day${f.days === 1 ? '' : 's'} past ${MILESTONE[f.key!].kind === 'deadline' ? 'the deadline' : 'your target'}`, action: 'Open' };
    case 'due': return { tone: f.days <= 7 ? 'warn' : 'neutral', icon: Hourglass, title: `${step}: ${name}`, sub: `Due ${daysText(f.days)}`, action: 'Open' };
    case 'request': return { tone: 'accent', icon: FileWarning, title: f.clientIds.length === 1 ? `Ask ${name} for the year-end documents` : `Ask ${f.clientIds.length} clients for their year-end documents`, sub: 'A list for each client, from its profile', action: 'Request' };
    case 'remind': return { tone: 'warn', icon: Hourglass, title: `Documents from ${name}`, sub: `${f.days} day${f.days === 1 ? '' : 's'} past the deadline`, action: 'Remind' };
    case 'week': return { tone: 'accent', icon: CalendarCheck2, title: `${name} is planned for this week`, sub: 'Closing the books', action: 'Open' };
    case 'gf': return { tone: 'neutral', icon: Users, title: `Set the general meeting for ${name}`, sub: `Approval due ${daysText(f.days)}`, action: 'Open' };
    case 'plan': return { tone: 'neutral', icon: CalendarCheck2, title: `${f.clientIds.length} client${f.clientIds.length === 1 ? ' has' : 's have'} no week planned`, sub: 'Ledger can spread them over the weeks you have', action: 'Plan' };
  }
}

export const FOCUS_TONE: Record<string, string> = { danger: 'bg-danger-soft text-danger', warn: 'bg-warn-soft text-warn', accent: 'bg-accent-soft text-accent-ink', neutral: 'bg-sunken text-ink-2' };

export function FocusList({ season, clientName, onOpen, onRequest, onPlan, limit = 8 }: {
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
    <section className="@container rounded-2xl border border-line bg-surface" aria-label="Needs you now">
      <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2">
        <h2 className="text-[13px] font-semibold">Needs you now</h2>
        {items.length > 0 && <span className="num text-[11.5px] text-ink-3">{items.length}</span>}
      </div>
      {items.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-2 px-2 pb-2 @2xl:grid-cols-2 @6xl:grid-cols-3">
          {shown.map((f, i) => {
            const l = line(f);
            const Icon = l.icon;
            return (
              <li key={`${f.kind}-${f.key ?? ''}-${f.clientIds.join()}-${i}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-hover/60">
                <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', FOCUS_TONE[l.tone])}><Icon className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">{l.title}</span>
                  <span className="block truncate text-[11.5px] text-ink-3">{l.sub}</span>
                </span>
                <Button size="sm" variant={l.tone === 'danger' ? 'secondary' : 'ghost'} onClick={l.run}>{l.action}</Button>
              </li>
            );
          })}
          {items.length > limit && <li className="col-span-full"><button onClick={() => setAll(!all)} className="w-full rounded-lg py-1.5 text-[12px] font-medium text-ink-3 hover:bg-hover hover:text-ink">{all ? 'Show fewer' : `Show all ${items.length}`}</button></li>}
        </ul>
      ) : (
        <div className="flex items-center gap-3 px-4 pb-4 text-[12.5px] text-ink-2"><CheckCircle2 className="size-5 text-ok" /> Nothing needs you right now.</div>
      )}
    </section>
  );
}
