import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { CalendarPlus, Check, Clock } from 'lucide-react';
import { AgendaDay, AgendaView } from '../components/calendar/AgendaView';
import { TaskChip, sortDay } from '../components/calendar/chips';
import { ClientsView } from '../components/calendar/ClientsView';
import { MonthView } from '../components/calendar/MonthView';
import { YearView } from '../components/calendar/YearView';
import { filterChip, FilterMenu } from '../components/FilterMenu';
import { Page } from '../components/Shell';
import { TimeGrid } from '../components/TimeGrid';
import { useUI } from '../components/ui-state';
import { useStore } from '../data/store';
import { addDays, addMonths, endOfMonth, isoWeek, isISODate, monthGrid, parts, startOfMonth, startOfWeek, type ISODate } from '../lib/dates';
import { formatDate, formatDayLong, formatDayName, formatMonthName, formatRange } from '../lib/format';
import { holidayName } from '../lib/holidays';
import { GROUPS, GROUP_COLOR, GROUP_LABEL, groupOf, typeColor } from '../lib/insights';
import { STATUS_LABEL, TYPE_LABEL } from '../lib/labels';
import { PHONE, useMedia } from '../lib/media';
import { sortMeetings } from '../lib/meetings';
import { TASK_STATUSES, TASK_TYPES, type Occurrence, type TaskStatus } from '../lib/types';
import { useRoute } from '../router';
import { StatusIcon } from '../ui/badges';
import { Button } from '../ui/button';
import { Segmented, Select } from '../ui/field';
import { PeriodNav } from '../ui/period';
import { byName } from '../lib/names';

export type CalendarView = 'year' | 'month' | 'week' | 'day' | 'agenda' | 'clients';
const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'year', label: 'Year' }, { value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' },
  { value: 'agenda', label: 'Agenda' }, { value: 'clients', label: 'Clients' },
];
const asView = (v: string | null | undefined): CalendarView | null => (VIEWS.some((x) => x.value === v) ? v as CalendarView : null);

/** What can be done here that doesn't show. */
const HINT: Partial<Record<CalendarView, string>> = {
  month: 'Drag a task to another day to move it',
  week: 'Click a time to book a meeting. Drag a task into the hours to set time aside for it',
  day: 'Click a time to book a meeting. Drag a task into the hours to set time aside for it',
  clients: 'Click a dot to see what is due that day',
};

const WORKWEEK_KEY = 'ledger-calendar-workweek';
const readWorkweek = () => { try { return localStorage.getItem(WORKWEEK_KEY) === '1'; } catch { return false; } };

export function Calendar() {
  const { snap, today, patchOccurrence, calendar, repo } = useStore();
  const ui = useUI();
  const { query } = useRoute();
  // Links can carry anything: unknown views and dates fall back instead of breaking the page.
  const [view, setView] = useState<CalendarView>(asView(query.get('view')) ?? asView(snap.workspace.settings.defaultCalendarView) ?? 'month');
  const [cursor, setCursor] = useState<ISODate>(() => { const d = query.get('date'); return d && isISODate(d) ? d : today; });
  // A link followed while the calendar is already open (a meeting notification, a chart's day) moves it there too.
  const qView = asView(query.get('view')), qDate = query.get('date');
  useEffect(() => {
    if (qView) setView(qView);
    if (qDate && isISODate(qDate)) setCursor(qDate);
  }, [qView, qDate]);
  const [clients, setClients] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<TaskStatus[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<ISODate | null>(null);
  // The week view can leave out the weekend, to give the working days more room. Remembered on this device.
  const [workweek, setWorkweek] = useState(readWorkweek);
  const toggleWorkweek = () => setWorkweek((w) => { try { localStorage.setItem(WORKWEEK_KEY, w ? '0' : '1'); } catch { /* ignore */ } return !w; });

  const [y, m] = parts(cursor);
  const days = useMemo<ISODate[]>(() => {
    const span = (from: ISODate, to: ISODate) => { const out: ISODate[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
    if (view === 'year') return span(`${y}-01-01`, `${y}-12-31`);
    if (view === 'month') return monthGrid(cursor);
    if (view === 'agenda' || view === 'clients') return span(startOfMonth(cursor), endOfMonth(cursor));
    if (view === 'day') return [cursor];
    return Array.from({ length: workweek ? 5 : 7 }, (_, i) => addDays(startOfWeek(cursor), i));
  }, [view, cursor, y, workweek]);
  const first = days[0], last = days[days.length - 1];

  const byDay = useMemo(() => {
    const out = new Map<ISODate, Occurrence[]>();
    for (const o of snap.occurrences) {
      if (o.dueDate < first || o.dueDate > last) continue;
      if (clients.length && !clients.includes(o.clientId)) continue;
      if (statuses.length && !statuses.includes(o.status)) continue;
      if (types.length && !types.includes(o.taskType)) continue;
      const list = out.get(o.dueDate) ?? [];
      list.push(o);
      out.set(o.dueDate, list);
    }
    for (const l of out.values()) l.sort(sortDay);
    return out;
  }, [snap.occurrences, first, last, clients, statuses, types]);
  // Meetings follow the client filter; status and type are about tasks.
  const meetings = useMemo(() => sortMeetings(snap.meetings.filter((x) => x.date >= first && x.date <= last
    && (!clients.length || (x.clientId !== null && clients.includes(x.clientId))))), [snap.meetings, first, last, clients]);
  const meetingsOn = (d: ISODate) => meetings.filter((x) => x.date === d);
  // Time set aside for tasks on the days shown (the same client filter as the tasks).
  const blocks = useMemo(() => snap.occurrences.filter((o) => o.plannedOn && o.plannedOn >= first && o.plannedOn <= last && o.status !== 'cancelled'
    && (!clients.length || clients.includes(o.clientId))), [snap.occurrences, first, last, clients]);
  const blocksOn = (d: ISODate) => blocks.filter((b) => b.plannedOn === d);

  const unit: 'year' | 'month' | 'week' | 'day' = view === 'year' ? 'year' : view === 'week' ? 'week' : view === 'day' ? 'day' : 'month';
  const move = (n: number) => setCursor((c) => (unit === 'year' ? `${parts(c)[0] + n}-01-01` : unit === 'month' ? addMonths(startOfMonth(c), n) : addDays(c, (unit === 'day' ? 1 : 7) * n)));
  // The period in the page's largest type, its year (or the week's dates) lighter: the heading of a calendar is when, not "Calendar".
  const [head, tail] = unit === 'year' ? [String(y), ''] : unit === 'month' ? [formatMonthName(cursor), ` ${y}`] : unit === 'day' ? [formatDayName(cursor), ` ${y}`]
    : [`Week ${isoWeek(first).week}`, ` · ${formatRange(first, last)} ${parts(last)[0]}`];
  const openDay = (d: ISODate) => { setCursor(d); setView('day'); };

  const onDrop = (e: DragEvent, day: ISODate) => {
    e.preventDefault();
    setDropTarget(null);
    const id = e.dataTransfer.getData('text/ledger-task');
    const task = snap.occurrences.find((o) => o.id === id);
    if (task && task.dueDate !== day) void patchOccurrence(id, { dueDate: day }, `Moved to ${formatDate(day)}`);
  };
  const dropProps = (day: ISODate) => ({
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('text/ledger-task')) { e.preventDefault(); setDropTarget(day); } },
    onDragLeave: () => setDropTarget((d) => (d === day ? null : d)),
    onDrop: (e: DragEvent) => onDrop(e, day),
  });
  // Book on the day in view: today when it is showing, otherwise the first day shown.
  const phone = useMedia(PHONE);
  const [picked, setPicked] = useState<ISODate | null>(null);
  const near = view === 'day' ? cursor : view === 'month' ? (startOfMonth(today) === startOfMonth(cursor) ? today : startOfMonth(cursor)) : first <= today && today <= last ? today : first;
  // On a phone the month has a day picked, written out underneath it.
  const pickedDay = picked && picked >= first && picked <= last ? picked : near;
  const newMeetingDay = phone && view === 'month' ? pickedDay : near;
  // The legend names only the types on screen.
  const shownGroups = useMemo(() => {
    const present = new Set([...byDay.values()].flat().map((o) => groupOf(o.taskType)));
    return GROUPS.filter((g) => present.has(g));
  }, [byDay]);

  return (
    <Page title="Calendar" barTitle={head + tail} hideTitle wide>
      <h1 className="sr-only">Calendar</h1>
      <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-3">
        <h2 data-title className="mr-auto min-w-0 truncate text-display font-semibold max-md:basis-full" aria-live="polite">{head}<span className="font-normal text-ink-3">{tail}</span></h2>
        <PeriodNav unit={unit} onMove={move} onNow={() => setCursor(today)} />
        {repo.meetings && <Button onClick={() => ui.openMeeting({ mode: 'new', date: newMeetingDay })} aria-keyshortcuts="m" title="New meeting" keys="M" className="max-md:ml-auto"><CalendarPlus /> New meeting</Button>}
      </div>
      {/* On a phone the row scrolls sideways instead of stacking up above the calendar. */}
      <div className="mb-4 flex items-center gap-2 md:max-lg:gap-1 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none] md:flex-wrap">
        <div className="mr-auto max-md:hidden"><Segmented label="Calendar view" value={view} onChange={setView} options={VIEWS} /></div>
        <div className="w-[104px] shrink-0 md:hidden"><Select aria-label="Calendar view" value={view} onChange={(e) => setView(e.target.value as CalendarView)}>
          {VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
        </Select></div>
        {view === 'week' && (
          <button type="button" aria-pressed={workweek} onClick={toggleWorkweek} title="Show only Monday to Friday" className={filterChip(workweek)}>Mon–Fri</button>
        )}
        <FilterMenu label="Client" searchable options={[...snap.clients].sort(byName).map((c) => ({ value: c.id, label: c.name }))} selected={clients} onChange={setClients} />
        <FilterMenu label="Status" options={TASK_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s], icon: <StatusIcon status={s} /> }))} selected={statuses} onChange={setStatuses} />
        <FilterMenu label="Type" options={TASK_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t], icon: <span aria-hidden className="h-3.5 w-[3px] shrink-0 rounded-full" style={{ background: typeColor(t) }} /> }))} selected={types} onChange={setTypes} />
      </div>

      {/* A new view or period arrives with a short rise; moving through days and weeks doesn't flicker. */}
      <div key={unit === 'day' || unit === 'week' ? view : `${view}-${first}`} className="animate-rise-in">
        {view === 'week' || view === 'day' ? (
          <TimeGrid days={days} meetings={meetings} today={today} holiday={(d) => holidayName(d, calendar)}
            blocks={blocks} onPlan={repo.flow ? (id, day, start, end) => void patchOccurrence(id, { plannedOn: day, plannedStart: start, plannedEnd: end }, `Time set aside: ${formatDayLong(day)}, ${start}–${end}`) : undefined}
            taskDropTarget={dropTarget} setTaskDropTarget={setDropTarget} onTaskDrop={onDrop}
            taskCell={(d) => (byDay.get(d) ?? []).map((t) => <TaskChip key={t.id} task={t} today={today} compact={view === 'week'} />)} />
        ) : view === 'month' ? (
          <>
            <MonthView days={days} month={m} today={today} byDay={byDay} meetingsOn={meetingsOn} dropTarget={dropTarget} dropProps={dropProps}
              openDay={openDay} openWeek={(d) => { setCursor(d); setView('week'); }} picked={phone ? pickedDay : undefined} onPick={phone ? setPicked : undefined} />
            {phone && <div className="mt-4"><AgendaDay day={pickedDay} today={today} tasks={byDay.get(pickedDay) ?? []} meetings={meetingsOn(pickedDay)} blocks={blocksOn(pickedDay)} /></div>}
          </>
        ) : view === 'agenda' ? (
          <AgendaView days={days} today={today} byDay={byDay} meetingsOn={meetingsOn} blocksOn={blocksOn} />
        ) : view === 'year' ? (
          <YearView year={y} today={today} byDay={byDay} openDay={openDay} openMonth={(d) => { setCursor(d); setView('month'); }} />
        ) : (
          <ClientsView days={days} today={today} byDay={byDay} />
        )}
      </div>

      {view !== 'year' && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-ink-3">
          {shownGroups.map((g) => <span key={g} className="inline-flex items-center gap-1.5"><span className="h-3 w-[3px] rounded-full" style={{ background: GROUP_COLOR[g] }} />{GROUP_LABEL[g]}</span>)}
          {repo.meetings && view !== 'clients' && <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-accent" />Meeting</span>}
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] border border-danger/50 bg-danger-soft" />Overdue</span>
          {view !== 'agenda' && view !== 'clients' && !(phone && view === 'month') && <>
            <span className="inline-flex items-center gap-1.5"><Clock className="size-3 text-warn" />Waiting for client</span>
            <span className="inline-flex items-center gap-1.5"><Check className="size-3 text-ok" strokeWidth={3} />Done</span>
          </>}
          {HINT[view] && <span className="ml-auto max-md:hidden">{HINT[view]}</span>}
        </div>
      )}
    </Page>
  );
}
