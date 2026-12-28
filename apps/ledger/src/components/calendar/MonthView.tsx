// The month: six weeks that fill the screen, week numbers down the side, and in each day its meetings, its open work
// (the same task for several clients folded into one "×4" chip) and how much is already done. As many lines show
// as the day has room for; the rest is one click away.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Check, ListChecks, Plus, Users } from 'lucide-react';
import { useStore } from '../../data/store';
import { isoWeek, parts, type ISODate } from '../../lib/dates';
import { formatDayLong, formatDayName } from '../../lib/format';
import { holidayName } from '../../lib/holidays';
import { isOpen, type Meeting, type Occurrence } from '../../lib/types';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Menu, MenuItem, Popover } from '../../ui/overlay';
import { useUI } from '../ui-state';
import { GroupChip, MeetingChip, TaskChip, groupDay } from './chips';

const LINE = 22; // px per chip line, gap included

const late = (list: Occurrence[], today: ISODate) => list.some((t) => isOpen(t.status) && t.dueDate < today);

export function MonthView({ days, month, today, byDay, meetingsOn, dropTarget, dropProps, openDay, openWeek, picked, onPick }: {
  days: ISODate[];
  month: number;
  today: ISODate;
  byDay: Map<ISODate, Occurrence[]>;
  meetingsOn: (d: ISODate) => Meeting[];
  dropTarget: ISODate | null;
  dropProps: (d: ISODate) => { onDragOver: (e: DragEvent) => void; onDragLeave: () => void; onDrop: (e: DragEvent) => void };
  openDay: (d: ISODate) => void;
  openWeek: (d: ISODate) => void;
  /** On a phone: the day listed under the month, and choosing another. */
  picked?: ISODate;
  onPick?: (d: ISODate) => void;
}) {
  const ui = useUI();
  const { repo, calendar } = useStore();
  // How many lines fit in a day: from the grid's height, which follows the window.
  const grid = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState(4);
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setLines(Math.max(2, Math.floor((e.contentRect.height / 6 - 34) / LINE))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

  return (
    <Card className="flex flex-col sm:h-[max(620px,calc(100dvh-218px))]">
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))] border-b border-line sm:grid-cols-[36px_repeat(7,minmax(0,1fr))]">
        <div className="hidden sm:block" />
        {weeks[0].map((d) => (
          <div key={d} className="py-2 text-caption font-medium text-ink-3 max-sm:text-center sm:px-2">
            {new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))}
          </div>
        ))}
      </div>
      <div ref={grid} className="grid min-h-0 flex-1 grid-cols-[repeat(7,minmax(0,1fr))] sm:grid-cols-[36px_repeat(7,minmax(0,1fr))] sm:grid-rows-6">
        {weeks.map((week) => [
          <button key={`w${week[0]}`} onClick={() => openWeek(week[0])} title={`Open week ${isoWeek(week[0]).week}`}
            className="num hidden border-r border-b border-line pt-2 text-center text-caption text-ink-3 hover:bg-hover hover:text-ink sm:block">
            {isoWeek(week[0]).week}
          </button>,
          ...week.map((d, i) => {
            const list = byDay.get(d) ?? [];
            const dayMeetings = meetingsOn(d);
            const openItems = groupDay(list.filter((t) => isOpen(t.status)));
            const closed = list.filter((t) => !isOpen(t.status));
            const outside = parts(d)[1] !== month;
            const weekend = i >= 5;
            const holiday = holidayName(d, calendar);
            const openCount = list.length - closed.length;
            // Meetings, then open work; what doesn't fit (and finished work) folds into one line.
            const items = [...dayMeetings.map((m) => ({ key: m.id, el: <MeetingChip key={m.id} m={m} /> })),
              ...openItems.map((x) => (Array.isArray(x)
                ? { key: `g${x[0].id}`, el: <GroupChip key={`g${x[0].id}`} tasks={x} today={today} /> }
                : { key: x.id, el: <TaskChip key={x.id} task={x} today={today} compact /> }))];
            const fit = items.length + (closed.length ? 1 : 0) > lines ? Math.max(0, lines - 1) : items.length;
            const hidden = items.length - fit;
            return (
              <div key={d} {...dropProps(d)}
                onDoubleClick={(e) => { if (e.target === e.currentTarget) ui.openNewTask({ dueDate: d }); }}
                className={cn('group/cell relative flex min-w-0 flex-col gap-0.5 overflow-hidden border-line p-1 max-sm:min-h-[52px] max-sm:items-center sm:border-r sm:border-b sm:[&:nth-child(8n)]:border-r-0',
                  (weekend || holiday) && 'sm:bg-canvas/50', outside && 'sm:bg-canvas/70 [&>*]:opacity-60', dropTarget === d && 'bg-accent-soft ring-2 ring-accent/40 ring-inset',
                  picked === d && 'max-sm:rounded-lg max-sm:bg-accent-soft')}
                aria-label={`${formatDayLong(d)}${holiday ? `, ${holiday}` : ''}: ${list.length} task${list.length === 1 ? '' : 's'}${dayMeetings.length ? `, ${dayMeetings.length} meeting${dayMeetings.length === 1 ? '' : 's'}` : ''}`}>
                <div className="mb-0.5 flex shrink-0 items-center gap-1 sm:pr-0.5 sm:pl-1">
                  <button onClick={() => (onPick ? onPick(d) : openDay(d))} aria-label={onPick ? `Show ${formatDayLong(d)}` : `Open ${formatDayLong(d)}`} aria-pressed={onPick ? picked === d : undefined}
                    className={cn('num flex size-[22px] shrink-0 items-center justify-center rounded-full text-small transition-shadow max-sm:size-7 max-sm:text-body max-sm:before:absolute max-sm:before:inset-0 sm:hover:ring-2 sm:hover:ring-line-strong',
                      d === today ? 'bg-accent font-semibold text-on-accent' : outside ? 'text-ink-3' : 'text-ink-2')}>{parts(d)[2]}</button>
                  {holiday && <span className="truncate text-caption text-ink-3 max-sm:hidden" title={`${holiday}, public holiday`}>{holiday}</span>}
                  {/* How busy the day is, at the right; on hover the same place offers "add". */}
                  <span className="relative ml-auto flex h-[22px] items-center justify-end max-sm:hidden">
                    {openCount > 2 && !holiday && <span className="num px-1 text-caption whitespace-nowrap text-ink-3 transition-opacity group-hover/cell:opacity-0">{openCount} open</span>}
                    <Menu label={`Add on ${formatDayLong(d)}`} align="end" trigger={
                      <button aria-label={`Add on ${formatDayLong(d)}`}
                        className="absolute right-0 flex size-[22px] items-center justify-center rounded-md text-ink-3 opacity-0 transition-opacity group-hover/cell:opacity-100 hover:bg-ink/[0.06] hover:text-ink focus-visible:opacity-100 data-[state=open]:opacity-100">
                        <Plus className="size-3.5" />
                      </button>
                    }>
                      <MenuItem onSelect={() => ui.openNewTask({ dueDate: d })}><ListChecks /> Task</MenuItem>
                      {repo.meetings && <MenuItem onSelect={() => ui.openMeeting({ mode: 'new', date: d })}><Users /> Meeting</MenuItem>}
                    </Menu>
                  </span>
                </div>
                {/* On a phone a cell is too narrow for titles: up to three dots say what the day holds, and a tap lists it below. */}
                {(dayMeetings.length > 0 || openCount > 0) && (
                  <span aria-hidden className="flex gap-[3px] sm:hidden">
                    {[...(late(list, today) ? ['bg-danger'] : []), ...dayMeetings.map(() => 'bg-accent'), ...list.filter((t) => isOpen(t.status) && t.dueDate >= today).map(() => 'bg-ink-3/60')]
                      .slice(0, 3).map((c, k) => <span key={k} className={cn('size-[5px] rounded-full', c)} />)}
                  </span>
                )}
                <div className="@container flex min-h-0 flex-col gap-0.5 max-sm:hidden">
                  {items.slice(0, fit).map((x) => x.el)}
                  {(hidden > 0 || closed.length > 0) && (
                    <Popover label={formatDayName(d)} trigger={
                      <button className="flex h-5 max-w-full shrink-0 items-center gap-1 overflow-hidden rounded px-1.5 text-left text-caption font-medium whitespace-nowrap text-ink-3 hover:bg-hover hover:text-ink">
                        {hidden > 0 ? `+${hidden} more` : <><Check className="size-3 text-ok" strokeWidth={3} />{closed.length} done</>}
                        {hidden > 0 && closed.length > 0 && <span className="font-normal @max-[7rem]:hidden">· {closed.length} done</span>}
                      </button>
                    }>
                      <div className="w-80 p-2">
                        <div className="mb-1.5 flex items-baseline px-1.5 pt-1 text-body font-semibold">
                          {formatDayName(d)}
                          <button onClick={() => openDay(d)} className="ml-auto text-small font-medium text-accent hover:underline">Open day</button>
                        </div>
                        <div className="flex max-h-96 flex-col gap-0.5 overflow-y-auto">
                          {items.map((x) => x.el)}
                          {closed.map((t) => <TaskChip key={t.id} task={t} today={today} />)}
                        </div>
                      </div>
                    </Popover>
                  )}
                </div>
              </div>
            );
          }),
        ])}
      </div>
    </Card>
  );
}
