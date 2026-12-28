// The widgets Home can show. Each one fills the cell the dashboard gives it and scrolls inside if it needs to.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CalendarCheck, Check, FileText, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Pin, Sun, Users, Zap } from 'lucide-react';
import { useStore } from '../../data/store';
import { addDays, addMonths, diffDays, isISODate, isoWeek, localISODate, minutesNow, monthGrid, parts, startOfMonth, startOfWeek, type ISODate } from '../../lib/dates';
import { sortTasks } from '../../lib/filters';
import { formatDate, formatDayName, formatDue, formatMonth, formatWeekdayShort, greeting } from '../../lib/format';
import { TYPE_LABEL } from '../../lib/labels';
import { isOpen, TASK_TYPES, type Meeting, type Occurrence } from '../../lib/types';
import { sortMeetings, toMinutes } from '../../lib/meetings';
import { UPCOMING_CHOICES, type WidgetItem, type WidgetType } from '../../lib/widgets';
import { readSeasonSettings, seasonFor } from '../../lib/yearEnd';
import { docsDue, readDocs } from '../../lib/yearEndDocs';
import { Link, useRoute } from '../../router';
import { ClientAvatar } from '../../ui/avatar';
import { IconButton } from '../../ui/button';
import { Card, CardHead } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Bar, Ring } from '../../ui/meter';
import { MenuRadio, Menu } from '../../ui/overlay';
import { statGrid, StatTile } from '../../ui/stats';
import { useScrollBody } from '../../ui/scroll';
import { QuietLine } from '../../ui/states';
import { ActivityList } from '../ActivityList';
import { QuickAdd } from '../QuickAdd';
import { TaskTable } from '../TaskTable';
import { useUI } from '../ui-state';
import { WaitingRows } from '../WaitingRows';
import { byName } from '../../lib/names';

export interface WidgetProps {
  item: WidgetItem;
  update: (patch: Partial<WidgetItem>) => void;
  /** Whether Home shows a widget of this type too, so one doesn't repeat what another already lists. */
  has: (type: WidgetType) => boolean;
}

/** The card most widgets sit in: a heading with a count and an action, and a body that scrolls. */
export function Frame({ title, count, action, children, tone, padded }: { title: string; count?: ReactNode; action?: ReactNode; children: ReactNode; tone?: 'danger'; padded?: boolean }) {
  const { ref, more, alone } = useScrollBody();
  return (
    <Card as="section" aria-label={title} className="flex h-full min-h-0 flex-col">
      <CardHead title={title} count={count} actions={action} tone={tone} className="flex-nowrap" />
      <div ref={ref} tabIndex={alone ? 0 : undefined} className={cn('@container min-h-0 flex-1 overflow-y-auto focus-visible:-outline-offset-2', padded && 'px-[18px] py-4', more && '[mask-image:linear-gradient(to_bottom,black_calc(100%-36px),transparent)]')}>{children}</div>
    </Card>
  );
}

/** One line in a widget's list: the same height, padding and hover everywhere. */
export const rowCls = 'flex w-full items-center gap-3 px-[18px] py-2 text-left transition-colors hover:bg-hover/70';

export const linkCls = 'rounded text-small font-medium text-accent hover:underline';

function useOpenTasks() {
  const { snap } = useStore();
  return useMemo(() => snap.occurrences.filter((o) => isOpen(o.status)), [snap.occurrences]);
}

function useDoneToday() {
  const { snap, today } = useStore();
  // Finished today (by local date), including work that was due earlier: it all counts towards today.
  return useMemo(() => snap.occurrences
    .filter((o) => o.status === 'done' && o.completedAt && localISODate(new Date(o.completedAt)) === today)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')), [snap.occurrences, today]);
}

/** A count inside the summary sentence that is also a link to the matching list. */
function Count({ n, label, to, tone }: { n: number; label: string; to: string; tone: 'danger' | 'accent' | 'warn' | 'neutral' }) {
  const tones = { danger: 'text-danger', accent: 'text-accent-ink', warn: 'text-warn', neutral: 'text-ink' };
  return (
    <Link to={to} className={cn('font-medium underline decoration-current/25 underline-offset-[3px] hover:decoration-current', n > 0 ? tones[tone] : 'text-ink-3')}>
      <span className="tnum">{n}</span> {label}
    </Link>
  );
}

export function GreetingWidget() {
  const { snap, today } = useStore();
  const open = useOpenTasks();
  const doneToday = useDoneToday();
  const dueToday = open.filter((o) => o.dueDate === today);
  const overdue = open.filter((o) => o.dueDate < today).length;
  const upcoming = open.filter((o) => o.dueDate > today && o.dueDate <= addDays(today, 14)).length;
  const urgent = dueToday.filter((t) => t.priority === 'urgent' || t.priority === 'high').length;
  const planned = dueToday.length + doneToday.length;
  const name = snap.workspace.settings.displayName?.trim();
  return (
    <section className="relative flex h-full items-center gap-6 max-lg:py-1">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="num text-small text-ink-3">{formatDayName(today)} · Week {isoWeek(today).week}</p>
        <h1 className="text-hero leading-[1.15] font-semibold tracking-[-0.03em]">{greeting()}{name ? `, ${name}` : ''}</h1>
        <nav aria-label="Summary" className="mt-0.5 text-title text-pretty text-ink-2">
          <Count n={dueToday.length} label="due today" to="/tasks?view=today" tone="accent" />,{' '}
          <Count n={overdue} label="overdue" to="/tasks?view=overdue" tone="danger" /> and{' '}
          <Count n={upcoming} label="in the next 14 days" to="/tasks?status=todo,in_progress,waiting&due=next_14" tone="neutral" />.
          {urgent > 0 && <> Start with the {urgent} high-priority task{urgent === 1 ? '' : 's'} due today.</>}
        </nav>
      </div>
      {planned > 0 && (
        // On a phone only the ring, beside the greeting, with the numbers inside it.
        <div className="flex shrink-0 items-center gap-3 max-sm:absolute max-sm:top-1 max-sm:right-0">
          <Ring value={doneToday.length} total={planned} size={46} stroke={5} label={`${doneToday.length} of ${planned} done today`}>
            {doneToday.length >= planned ? <Check className="size-5 text-ok" strokeWidth={2.4} /> : <span className="num text-caption font-semibold sm:hidden">{doneToday.length}/{planned}</span>}
          </Ring>
          <p className="flex flex-col text-small text-ink-3 max-sm:hidden" aria-hidden>
            <span className="num text-title font-semibold text-ink">{doneToday.length} of {planned}</span>done today
          </p>
        </div>
      )}
    </section>
  );
}

export function QuickAddWidget({ item }: WidgetProps) {
  return <QuickAdd slim={item.h === 1} className={cn('min-h-14', item.h > 1 && 'h-full')} />;
}

/** A heading between two lists in one card. */
const Band = ({ children, detail }: { children: ReactNode; detail?: ReactNode }) => (
  <h3 className="flex h-9 items-center gap-2 border-y border-line bg-band px-[18px] text-small font-semibold">{children}{detail && <span className="font-normal text-ink-3">{detail}</span>}</h3>
);

export function TodayWidget({ has }: WidgetProps) {
  const { today, clientById } = useStore();
  const open = useOpenTasks();
  const doneToday = useDoneToday();
  const dueToday = useMemo(() => sortTasks(open.filter((o) => o.dueDate === today), 'priority', clientById), [open, today, clientById]);
  // A light day leaves room for what comes next, unless Home already lists it.
  const listsNext = has('upcoming');
  const next = useMemo(() => (listsNext || dueToday.length > 3 ? [] : sortTasks(open.filter((o) => o.dueDate > today && o.dueDate <= addDays(today, 14)), 'due', clientById).slice(0, 6 - dueToday.length)),
    [listsNext, dueToday.length, open, today, clientById]);
  const [showDone, setShowDone] = useState(false);
  const nothing = doneToday.length ? 'Everything due today is done.' : 'Nothing due today.';
  const Icon = doneToday.length ? CheckCircle2 : Sun;
  return (
    <Frame title="Today" count={dueToday.length ? `${dueToday.length} open` : undefined} action={<Link to="/tasks?view=today" className={linkCls}>Open in My Tasks</Link>}>
      <TaskTable tasks={dueToday} header={false} stacked hideDue addRow={{ dueDate: today }} />
      {!dueToday.length && (next.length
        ? <p className="flex h-(--row-h-stacked) items-center gap-3 pl-3 text-body text-ink-2"><Icon className={cn('size-[18px]', doneToday.length ? 'text-ok' : 'text-ink-3')} />{nothing}</p>
        : <QuietLine icon={Icon} good={doneToday.length > 0}>{nothing}</QuietLine>)}
      {doneToday.length > 0 && (
        <>
          <button onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}
            className="flex h-10 w-full items-center gap-3 border-t border-line pr-[18px] pl-3 text-left text-small text-ink-3 transition-colors hover:bg-hover/60 hover:text-ink">
            <span className="flex w-[18px] justify-center"><CheckCircle2 className="size-4 text-ok" /></span><span><span className="tnum">{doneToday.length}</span> finished today</span>
            <ChevronDown className={cn('ml-auto size-3.5 transition-transform', showDone && 'rotate-180')} />
          </button>
          {showDone && <div className="border-t border-line"><TaskTable tasks={doneToday} header={false} stacked hideDue /></div>}
        </>
      )}
      {next.length > 0 && <><Band detail="due after today">Next up</Band><TaskTable tasks={next} header={false} stacked /></>}
    </Frame>
  );
}

export function OverdueWidget() {
  const { today, clientById } = useStore();
  const ui = useUI();
  const open = useOpenTasks();
  const overdue = useMemo(() => sortTasks(open.filter((o) => o.dueDate < today), 'due', clientById), [open, today, clientById]);
  return (
    <Frame title="Overdue" tone={overdue.length ? 'danger' : undefined} count={overdue.length || undefined}
      action={overdue.length > 0 && (
        <span className="flex items-center gap-3">
          <button onClick={() => ui.setCatchUp(true)} className={cn(linkCls, 'inline-flex items-center gap-1')}><Zap className="size-3.5" /> Catch up</button>
          <Link to="/tasks?view=overdue" className={linkCls}>Review all</Link>
        </span>
      )}>
      {overdue.length ? <TaskTable tasks={overdue} header={false} stacked /> : <QuietLine icon={CheckCircle2} good>Nothing overdue. Everything due so far is done or rescheduled.</QuietLine>}
    </Frame>
  );
}

export function UpcomingWidget({ item, update }: WidgetProps) {
  const { today, clientById } = useStore();
  const open = useOpenTasks();
  const days = item.days ?? 14;
  const list = useMemo(() => sortTasks(open.filter((o) => o.dueDate > today && o.dueDate <= addDays(today, days)), 'due', clientById), [open, today, days, clientById]);
  return (
    <Frame title={`Next ${days} days`} count={list.length || undefined} action={
      <Menu label="How far ahead" align="end" trigger={<button className="-mr-2 inline-flex h-7 items-center gap-1 rounded-md px-2 text-small font-medium text-ink-2 hover:bg-hover hover:text-ink data-[state=open]:bg-hover">{days} days <ChevronDown className="size-3.5" /></button>}>
        <MenuRadio value={String(days)} onChange={(v) => update({ days: Number(v) })} options={UPCOMING_CHOICES.map((d) => ({ value: String(d), label: `Next ${d} days` }))} />
      </Menu>
    }>
      {list.length ? <TaskTable tasks={list} header={false} stacked groupBy="day" collapsible={false} /> : <QuietLine icon={CalendarCheck}>No deadlines in the next {days} days.</QuietLine>}
    </Frame>
  );
}

export function WeekWidget() {
  const { today } = useStore();
  const open = useOpenTasks();
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i);
    return { d, n: open.filter((o) => o.dueDate === d).length };
  });
  const max = Math.max(1, ...week.map((w) => w.n));
  const total = week.reduce((n, w) => n + w.n, 0);
  return (
    <Frame title="Next seven days" count={`${total} due`}>
      <ul className="flex h-full min-h-[190px] flex-col px-2.5 py-2">
        {week.map(({ d, n }) => (
          <li key={d} className="flex min-h-6 flex-1">
            <Link to={`/calendar?view=week&date=${d}`} className="flex w-full items-center gap-3 rounded-md px-2 transition-colors hover:bg-hover/70" aria-label={`${formatDate(d)}: ${n} due`}>
              <span className={cn('num w-12 text-small', d === today ? 'font-medium text-accent-ink' : n ? 'text-ink-2' : 'text-ink-3')}>{d === today ? 'Today' : `${formatWeekdayShort(d)} ${parts(d)[2]}`}</span>
              <Bar value={n} total={max} className="flex-1" />
              <span className={cn('num w-5 text-right text-small', n ? 'font-medium text-ink' : 'text-ink-3')}>{n}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function WaitingWidget() {
  const open = useOpenTasks();
  // Longest wait first (most overdue when that isn't known): what has sat with the client longest is what to chase.
  const waiting = useMemo(() => open.filter((o) => o.status === 'waiting')
    .sort((a, b) => (a.waitingSince ?? '9').localeCompare(b.waitingSince ?? '9') || a.dueDate.localeCompare(b.dueDate)), [open]);
  return (
    <Frame title="Waiting on clients" count={waiting.length || undefined}
      action={waiting.length > 0 && <Link to="/tasks?view=waiting" className={linkCls}>View all</Link>}>
      {waiting.length ? (
        <WaitingRows tasks={waiting} />
      ) : <QuietLine icon={CheckCircle2} good>Nothing is waiting on a client.</QuietLine>}
    </Frame>
  );
}

function weekEnd(today: ISODate) { return addDays(startOfWeek(today), 6); }

export function StatsWidget() {
  const { snap, today } = useStore();
  const open = useOpenTasks();
  const monday = startOfWeek(today);
  const finished = (from: ISODate, to: ISODate) => snap.occurrences.filter((o) => {
    if (o.status !== 'done' || !o.completedAt) return false;
    const d = localISODate(new Date(o.completedAt));
    return d >= from && d <= to;
  }).length;
  const overdue = open.filter((o) => o.dueDate < today);
  const oldest = overdue.reduce((d, o) => (o.dueDate < d ? o.dueDate : d), today);
  const week = open.filter((o) => o.dueDate >= today && o.dueDate <= weekEnd(today));
  const urgent = week.filter((o) => o.priority === 'high' || o.priority === 'urgent').length;
  const waiting = open.filter((o) => o.status === 'waiting').length;
  // Each number with the one thing that puts it in proportion.
  const tiles: { label: string; n: number; to: string; tone?: 'danger' | 'ok'; detail: string }[] = [
    { label: 'Open', n: open.length, to: '/tasks?view=open', detail: waiting ? `${waiting} waiting on a client` : 'none waiting on a client' },
    { label: 'Overdue', n: overdue.length, to: '/tasks?view=overdue', tone: 'danger', detail: overdue.length ? `oldest ${diffDays(today, oldest)} day${diffDays(today, oldest) === 1 ? '' : 's'}` : 'nothing late' },
    { label: 'Due this week', n: week.length, to: '/tasks?view=week', detail: urgent ? `${urgent} high priority` : 'none high priority' },
    { label: 'Done this week', n: finished(monday, today), to: '/tasks?view=completed', tone: 'ok', detail: `${finished(addDays(monday, -7), addDays(monday, -1))} last week` },
  ];
  return (
    <nav aria-label="Key numbers" className="h-full overflow-clip rounded-xl border border-line bg-line shadow-card">
      <div className={cn(statGrid, 'h-full')}>
        {tiles.map((t) => <StatTile key={t.label} label={t.label} value={t.n} to={t.to} tone={t.tone} detail={t.detail} />)}
      </div>
    </nav>
  );
}

/** Tasks finished in each of the last eight weeks: a single series, so one hue, no legend, the latest value labelled. */
export function ProgressWidget() {
  const { snap, today } = useStore();
  const weeks = useMemo(() => {
    const first = addDays(startOfWeek(today), -7 * 7);
    const rows = Array.from({ length: 8 }, (_, i) => ({ start: addDays(first, i * 7), done: 0, onTime: 0 }));
    for (const o of snap.occurrences) {
      if (o.status !== 'done' || !o.completedAt) continue;
      const d = localISODate(new Date(o.completedAt));
      const i = Math.floor(diffDays(d, first) / 7);
      if (i < 0 || i > 7) continue;
      rows[i].done++;
      if (d <= o.dueDate) rows[i].onTime++;
    }
    return rows;
  }, [snap.occurrences, today]);
  const total = weeks.reduce((n, w) => n + w.done, 0);
  const onTime = weeks.reduce((n, w) => n + w.onTime, 0);
  const max = Math.max(1, ...weeks.map((w) => w.done));
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? 7;
  return (
    <Frame title="Completed per week" padded>
      <div className="flex h-full min-h-[120px] flex-col gap-3">
        <p className="text-small text-ink-3">
          <span className="num text-title font-medium text-ink">{total}</span> in 8 weeks
          {total > 0 && <> · <span className="num text-title font-medium text-ink">{Math.round((onTime / total) * 100)}%</span> on time</>}
        </p>
        <div className="relative flex min-h-0 flex-1 items-end gap-1.5 border-b border-line" onMouseLeave={() => setHover(null)}>
          {weeks.map((w, i) => (
            <button key={w.start} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              aria-label={`Week ${isoWeek(w.start).week}: ${w.done} done, ${w.onTime} on time`}
              className="group flex h-full flex-1 items-end focus-visible:outline-offset-1">
              <span className={cn('block w-full rounded-t-[4px] transition-[height,background-color]', i === shown ? 'bg-accent' : 'bg-accent/45 group-hover:bg-accent/70')}
                style={{ height: `${Math.max(w.done ? 4 : 0, (w.done / max) * 100)}%` }} />
            </button>
          ))}
        </div>
        <p className="num -mt-1 flex justify-between text-caption text-ink-3" aria-hidden><span>W{isoWeek(weeks[0].start).week}</span><span>W{isoWeek(weeks[7].start).week}</span></p>
        <p className="text-small text-ink-2" aria-live="polite">
          Week {isoWeek(weeks[shown].start).week}{shown === 7 && ' (this week)'}: <span className="num font-medium">{weeks[shown].done}</span> done, <span className="num">{weeks[shown].onTime}</span> on time
        </p>
      </div>
    </Frame>
  );
}

export function AttentionWidget() {
  const { snap, today } = useStore();
  const rows = useMemo(() => {
    const by = new Map<string, { open: number; overdue: number; next: ISODate | null }>();
    for (const o of snap.occurrences) {
      if (!isOpen(o.status)) continue;
      const r = by.get(o.clientId) ?? { open: 0, overdue: 0, next: null };
      r.open++;
      if (o.dueDate < today) r.overdue++;
      else if (!r.next || o.dueDate < r.next) r.next = o.dueDate;
      by.set(o.clientId, r);
    }
    return snap.clients.filter((c) => c.status === 'active' && by.has(c.id))
      .map((c) => ({ c, ...by.get(c.id)! }))
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || byName(a.c, b.c));
  }, [snap.occurrences, snap.clients, today]);
  return (
    <Frame title="Clients needing attention" action={<Link to="/clients" className={linkCls}>All clients</Link>}>
      {rows.length ? (
        <ul className="divide-y divide-line/70">
          {rows.map((r) => (
            <li key={r.c.id}>
              <Link to={`/clients/${r.c.id}`} className={rowCls}>
                <ClientAvatar id={r.c.id} name={r.c.name} />
                <span className="min-w-0 flex-1 truncate text-body font-medium">{r.c.name}</span>
                {r.overdue > 0 && <span className="num shrink-0 text-small text-danger">{r.overdue} late</span>}
                <span className="num w-14 shrink-0 text-right text-small text-ink-3">{r.open} open</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <QuietLine icon={Users}>No client has open work.</QuietLine>}
    </Frame>
  );
}

export function PinnedWidget() {
  const { snap, today, clientById } = useStore();
  const pinned = (snap.workspace.settings.pinnedClients ?? []).map((id) => clientById.get(id)).filter((c) => !!c);
  return (
    <Frame title="Pinned clients" count={pinned.length || undefined}>
      {pinned.length ? (
        <ul className="divide-y divide-line/70">
          {pinned.map((c) => {
            const mine = snap.occurrences.filter((o) => o.clientId === c.id && isOpen(o.status));
            const overdue = mine.filter((o) => o.dueDate < today).length;
            const next = mine.filter((o) => o.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
            return (
              <li key={c.id}>
                <Link to={`/clients/${c.id}`} className={rowCls}>
                  <ClientAvatar id={c.id} name={c.name} size="md" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-body font-medium">{c.name}</span>
                      {overdue > 0 && <span className="num shrink-0 text-small text-danger">{overdue} late</span>}
                      <span className="num shrink-0 text-small text-ink-3">{mine.length} open</span>
                    </span>
                    <span className="truncate text-small text-ink-3">{next ? <><span className="num">{formatDue(next.dueDate, today)}</span> · {next.title}</> : 'No upcoming deadline'}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <QuietLine icon={Pin}>Pin a client from its page (the ··· menu) to keep it here and in the sidebar.</QuietLine>}
    </Frame>
  );
}

export function ActivityWidget() {
  const { snap } = useStore();
  return (
    <Frame title="Recent activity" padded>
      <ActivityList items={snap.activity} empty="Nothing has happened yet." limit={25} showClient />
    </Frame>
  );
}

export function NotesWidget() {
  const { snap, saveSettings } = useStore();
  const saved = snap.workspace.settings.homeNotes ?? '';
  const [text, setText] = useState(saved);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(text);
  latest.current = text;
  // Save shortly after typing stops, and on the way out.
  // What was last sent, so leaving the page saves only a real change.
  const sent = useRef(saved);
  useEffect(() => () => { window.clearTimeout(timer.current); if (latest.current !== sent.current) void saveSettings({ homeNotes: latest.current }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (v: string) => {
    setText(v);
    setState('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { sent.current = v; void saveSettings({ homeNotes: v }).then(() => setState('saved')); }, 700);
  };
  return (
    <Frame title="Notepad" action={<span className="text-caption text-ink-3" aria-live="polite">{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : ''}</span>}>
      <textarea value={text} onChange={(e) => change(e.target.value)} maxLength={2000} aria-label="Notepad"
        placeholder="Notes for today: calls to make, things to remember…"
        className="block h-full min-h-[80px] w-full resize-none bg-transparent px-[18px] py-3 text-body leading-relaxed placeholder:text-ink-3 focus:outline-none" />
    </Frame>
  );
}

export function DeadlinesWidget() {
  const { today, clientById } = useStore();
  const open = useOpenTasks();
  const rows = useMemo(() => TASK_TYPES.map((type) => {
    const list = open.filter((o) => o.taskType === type).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return { type, next: list[0] as Occurrence | undefined, n: list.length };
  }).filter((r) => r.next).sort((a, b) => a.next!.dueDate.localeCompare(b.next!.dueDate)), [open]);
  const ui = useUI();
  return (
    <Frame title="Deadline radar">
      {rows.length ? (
        <ul className="divide-y divide-line/70">
          {rows.map(({ type, next, n }) => (
            <li key={type}>
              <button onClick={() => ui.openTask(next!.id)} className={rowCls}>
                <span className="w-[86px] shrink-0 truncate text-body font-medium">{TYPE_LABEL[type]}</span>
                <span className="min-w-0 flex-1 truncate text-small text-ink-3">{clientById.get(next!.clientId)?.name}</span>
                <span className={cn('num shrink-0 text-small', next!.dueDate < today ? 'text-danger' : next!.dueDate === today ? 'text-accent-ink' : 'text-ink-2')}>{formatDue(next!.dueDate, today)}</span>
                <span className="num w-6 shrink-0 text-right text-small text-ink-3 @max-sm:hidden" title={`${n} open`}>{n}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <QuietLine icon={CalendarCheck}>No open deadlines.</QuietLine>}
    </Frame>
  );
}

export function CalendarWidget() {
  const { today } = useStore();
  const { navigate } = useRoute();
  const open = useOpenTasks();
  const [cursor, setCursor] = useState(() => startOfMonth(today));
  const counts = useMemo(() => {
    const m = new Map<ISODate, number>();
    for (const o of open) m.set(o.dueDate, (m.get(o.dueDate) ?? 0) + 1);
    return m;
  }, [open]);
  const month = parts(cursor)[1];
  return (
    <Frame title={formatMonth(cursor)} padded action={
      <span className="flex items-center gap-0.5">
        <IconButton size="sm" label="Previous month" onClick={() => setCursor((c) => addMonths(c, -1))}><ChevronLeft /></IconButton>
        <IconButton size="sm" label="Next month" className="-mr-1.5" onClick={() => setCursor((c) => addMonths(c, 1))}><ChevronRight /></IconButton>
      </span>
    }>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {monthGrid(cursor).slice(0, 7).map((d) => <span key={d} className="pb-1 text-caption text-ink-3">{formatWeekdayShort(d).slice(0, 2)}</span>)}
        {monthGrid(cursor).map((d) => {
          const n = counts.get(d) ?? 0;
          const inMonth = parts(d)[1] === month;
          return (
            <button key={d} onClick={() => navigate(`/calendar?view=week&date=${d}`)} aria-label={`${formatDate(d)}: ${n} due`}
              className={cn('mx-auto flex size-8 flex-col items-center justify-center rounded-lg text-small hover:bg-hover',
                !inMonth && 'text-ink-3', d === today && 'bg-accent font-semibold text-on-accent hover:bg-accent-hover')}>
              <span className="num leading-none">{parts(d)[2]}</span>
              <span className={cn('mt-0.5 size-1 rounded-full', n === 0 ? 'bg-transparent' : d === today ? 'bg-on-accent' : d < today ? 'bg-danger' : n >= 3 ? 'bg-accent' : 'bg-accent/45')} />
            </button>
          );
        })}
      </div>
    </Frame>
  );
}

export function DocumentsWidget() {
  const { snap, today, repo } = useStore();
  const rows = useMemo(() => {
    const active = snap.clients.filter((c) => c.status === 'active');
    const byId = new Map(active.map((c) => [c.id, c]));
    // Documents asked for from a client's Documents tab, and those the clients owe on this season's year-end lists.
    const loose = active.flatMap((c) => (c.documents ?? []).filter((d) => !d.received)
      .map((d) => ({ key: `${c.id}-${d.id}`, c, text: d.text, requestedOn: d.requestedOn, late: null as number | null, to: `/clients/${c.id}` })));
    const year = seasonFor(today);
    const { docsDays } = readSeasonSettings(snap.workspace.settings.yearEnd);
    const season = snap.yearEnds.filter((y) => y.year === year && byId.has(y.clientId) && (y.data as { inScope?: unknown } | null)?.inScope !== false)
      .flatMap((y) => {
        const raw = (y.data ?? {}) as { docs?: unknown; docsDueBy?: unknown };
        const items = readDocs(raw.docs);
        const due = docsDue(items, isISODate(raw.docsDueBy) ? raw.docsDueBy : null, today, year, docsDays);
        return items.filter((d) => d.from === 'client' && !d.done && !d.na && d.requestedOn)
          .map((d) => ({ key: `${y.clientId}-${d.id}`, c: byId.get(y.clientId)!, text: d.text, requestedOn: d.requestedOn, late: due?.overdue ? -due.daysLeft : null, to: `/year-end?tab=documents&client=${y.clientId}` }));
      });
    return [...loose, ...season].sort((a, b) => (b.late ?? -1) - (a.late ?? -1) || (a.requestedOn ?? '9').localeCompare(b.requestedOn ?? '9'));
  }, [snap.clients, snap.yearEnds, snap.workspace.settings.yearEnd, today]);
  return (
    <Frame title="Documents to collect" count={rows.length || undefined}>
      {!repo.current ? <QuietLine icon={FileText}>Available after the database update (Settings).</QuietLine>
        : rows.length ? (
          <ul className="divide-y divide-line/70">
            {rows.map((r) => {
              const age = r.requestedOn ? Math.max(0, diffDays(today, r.requestedOn)) : null;
              return (
                <li key={r.key}>
                  <Link to={r.to} className={rowCls}>
                    <ClientAvatar id={r.c.id} name={r.c.name} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-body font-medium">{r.text}</span>
                      <span className="truncate text-small text-ink-3">{r.c.name}</span>
                    </span>
                    {r.late !== null ? <span className="num shrink-0 text-small text-danger" title={`Past the deadline · requested ${formatDate(r.requestedOn!)}`}>{r.late}d late</span>
                      : age !== null && <span className={cn('num shrink-0 text-small', age >= 7 ? 'text-warn' : 'text-ink-3')} title={`Requested ${formatDate(r.requestedOn!)}`}>{age}d</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <QuietLine icon={FileText}>Nothing outstanding. Ask for documents from a client’s Documents tab or the year-end lists.</QuietLine>}
    </Frame>
  );
}

/** Today's meetings by the hour, then the next few. */
export function AgendaWidget() {
  const { snap, today, clientById, repo } = useStore();
  const ui = useUI();
  const nowMin = minutesNow();
  // Today's meetings and the time set aside for tasks, in one timeline.
  type Item = { key: string; date: ISODate; start: string; end: string; title: string; sub: string; block: boolean; open: () => void };
  const meeting = (m: Meeting): Item => ({ key: m.id, date: m.date, start: m.start, end: m.end, title: m.title, block: false, open: () => ui.openMeeting({ mode: 'edit', id: m.id }),
    sub: [(m.clientId ? clientById.get(m.clientId)?.name : null) ?? 'Internal', m.location].filter(Boolean).join(' · ') });
  const blocks: Item[] = snap.occurrences.filter((o) => o.plannedOn === today && o.plannedStart && o.plannedEnd && isOpen(o.status)).map((o) => ({
    key: `b:${o.id}`, date: today, start: o.plannedStart!, end: o.plannedEnd!, title: o.title, block: true, open: () => ui.openTask(o.id),
    sub: `Time set aside · ${clientById.get(o.clientId)?.name ?? ''}`,
  }));
  const todays = [...sortMeetings(snap.meetings.filter((m) => m.date === today)).map(meeting), ...blocks].sort((a, b) => a.start.localeCompare(b.start));
  const next = sortMeetings(snap.meetings.filter((m) => m.date > today)).slice(0, 4).map(meeting);
  const row = (m: Item, day?: boolean) => {
    const past = !day && toMinutes(m.end) <= nowMin;
    const live = !day && toMinutes(m.start) <= nowMin && nowMin < toMinutes(m.end);
    return (
      <li key={m.key}>
        <button onClick={m.open}
          className={cn('flex w-full items-start gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover', past && 'opacity-55')}>
          <span className="flex w-12 shrink-0 flex-col">
            <span className={cn('num text-small font-medium', live ? 'text-accent-ink' : 'text-ink')}>{day ? formatWeekdayShort(m.date) : m.start}</span>
            <span className="num text-caption text-ink-3">{day ? m.start : m.end}</span>
          </span>
          {/* A meeting has a solid bar; time for a task a dashed one, like its block in the calendar. */}
          <span className={cn('mt-0.5 self-stretch', m.block ? 'border-l-[3px] border-dashed border-ink-3/60' : cn('w-[3px] rounded-full', live ? 'bg-accent' : 'bg-accent/40'))} aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-body font-medium">{m.title}{live && <span className="ml-1.5 rounded bg-accent-soft px-1 text-caption font-normal text-accent-ink">Now</span>}</span>
            <span className="truncate text-small text-ink-3">{m.sub}</span>
          </span>
        </button>
      </li>
    );
  };
  return (
    <Frame title="Agenda" count={todays.length ? `${todays.length} today` : undefined}
      action={repo.meetings && <button onClick={() => ui.openMeeting({ mode: 'new' })} className={linkCls}>New meeting</button>}>
      {!repo.meetings ? <QuietLine icon={Users}>Meetings arrive with the database update (Settings).</QuietLine> : (
        <div className="flex flex-col gap-1 px-2.5 py-2">
          {todays.length ? <ul className="flex flex-col">{todays.map((m) => row(m))}</ul>
            : <p className="px-2 py-1.5 text-body text-ink-3">Nothing planned today.</p>}
          {next.length > 0 && <>
            <h3 className="mt-2 px-2 pb-0.5 text-small font-semibold">Coming up</h3>
            <ul className="flex flex-col">{next.map((m) => row(m, true))}</ul>
          </>}
        </div>
      )}
    </Frame>
  );
}
