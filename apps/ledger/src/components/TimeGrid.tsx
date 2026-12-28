// The calendar's week and day views: tasks along the top (they have a day, not a time), and below them the hours of
// the day with meetings placed at their time. Click an empty slot to book a meeting there; drag a meeting to move it.
// Drag a task from the top into the hours to set time aside for it (a block), and drag the block to move it.
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import { MapPin } from 'lucide-react';
import { useStore } from '../data/store';
import type { ISODate } from '../lib/dates';
import { formatDayLong, formatWeekdayShort } from '../lib/format';
import { durationMinutes, fromMinutes, layoutDay, toMinutes } from '../lib/meetings';
import { minutesNow, parts, weekday } from '../lib/dates';
import { isOpen, type Meeting, type Occurrence } from '../lib/types';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { useUI } from './ui-state';

export const HOUR_PX = 48;
/** What a meeting and a time block share: a tile with a slim bar in from its left edge, and a hairline of the page around it where two meet. */
const block = '@container absolute flex cursor-grab flex-col overflow-hidden rounded-md pr-1.5 pl-3 text-left text-small leading-[1.2] text-ink shadow-[0_0_0_1px_var(--c-surface)] transition-[filter] before:absolute before:inset-y-1 before:left-1 before:w-[3px] before:rounded-full hover:brightness-[0.97] active:cursor-grabbing';
const SNAP = 15;
const snap = (min: number) => Math.round(min / SNAP) * SNAP;

/** Minutes since midnight, now, ticking every minute. */
function useNowMinutes() {
  const [n, setN] = useState(() => minutesNow());
  useEffect(() => {
    const t = window.setInterval(() => setN(minutesNow()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return n;
}

export function TimeGrid({ days, meetings, blocks, onPlan, today, holiday, taskCell, onTaskDrop, taskDropTarget, setTaskDropTarget }: {
  days: ISODate[];
  meetings: Meeting[];
  /** Tasks with time set aside on these days. */
  blocks: Occurrence[];
  /** Sets aside time for a task (from a drag into the hours, or moving its block). */
  onPlan?: (id: string, day: ISODate, start: string, end: string) => void;
  today: ISODate;
  holiday: (d: ISODate) => string | null;
  /** The tasks of a day, for the row above the hours. */
  taskCell: (d: ISODate) => ReactNode;
  onTaskDrop: (e: DragEvent, d: ISODate) => void;
  taskDropTarget: ISODate | null;
  setTaskDropTarget: (d: ISODate | null) => void;
}) {
  const ui = useUI();
  const { run, clientById } = useStore();
  const now = useNowMinutes();
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ day: ISODate; min: number } | null>(null);
  const [dropAt, setDropAt] = useState<{ day: ISODate; min: number; len: number } | null>(null);
  const grab = useRef<{ kind: 'meeting' | 'block'; id: string; offset: number; len: number } | null>(null);

  const byDay = new Map<ISODate, Meeting[]>();
  for (const m of meetings) { const l = byDay.get(m.date) ?? []; l.push(m); byDay.set(m.date, l); }
  const blocksByDay = new Map<ISODate, Occurrence[]>();
  for (const b of blocks) { if (!b.plannedOn) continue; const l = blocksByDay.get(b.plannedOn) ?? []; l.push(b); blocksByDay.set(b.plannedOn, l); }

  // Open on the working day: 07:00, or earlier if a meeting or a block starts earlier.
  const firstStart = Math.min(7 * 60, ...meetings.filter((m) => days.includes(m.date)).map((m) => toMinutes(m.start)),
    ...blocks.filter((b) => b.plannedOn && days.includes(b.plannedOn)).map((b) => toMinutes(b.plannedStart!)));
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, (firstStart / 60) * HOUR_PX - 8);
  }, [days[0], days.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const minuteAt = (e: { clientY: number }, el: HTMLElement) => {
    const y = e.clientY - el.getBoundingClientRect().top;
    return Math.max(0, Math.min(24 * 60 - SNAP, (y / HOUR_PX) * 60));
  };

  const book = (e: MouseEvent<HTMLDivElement>, day: ISODate) => {
    if (e.target !== e.currentTarget) return;
    const start = Math.min(Math.floor(minuteAt(e, e.currentTarget) / 30) * 30, 23 * 60);
    ui.openMeeting({ mode: 'new', date: day, start: fromMinutes(start), end: fromMinutes(Math.min(start + 60, 23 * 60 + 59)) });
  };

  // A task dragged in from the row above has no grab: it gets an hour, starting where it is dropped.
  const isTask = (e: DragEvent) => e.dataTransfer.types.includes('text/ledger-task') && !!onPlan;
  const onDragOver = (e: DragEvent<HTMLDivElement>, day: ISODate) => {
    const g = grab.current ?? (isTask(e) ? { kind: 'block' as const, id: '', offset: 0, len: 60 } : null);
    if (!g || !(e.dataTransfer.types.includes('text/ledger-meeting') || e.dataTransfer.types.includes('text/ledger-block') || isTask(e))) return;
    e.preventDefault();
    const min = Math.max(0, Math.min(24 * 60 - g.len, snap(minuteAt(e, e.currentTarget) - g.offset)));
    setDropAt({ day, min, len: g.len });
  };
  const onDrop = (e: DragEvent<HTMLDivElement>, day: ISODate) => {
    e.preventDefault();
    const g = grab.current, at = dropAt;
    grab.current = null;
    setDropAt(null);
    if (!at) return;
    const len = g?.len ?? 60;
    const start = fromMinutes(at.min), end = fromMinutes(Math.min(at.min + len, 23 * 60 + 59));
    if (!g) {
      const id = e.dataTransfer.getData('text/ledger-task');
      const t = blocks.find((b) => b.id === id);
      // A task that already has a block keeps its length.
      const keep = t?.plannedStart && t.plannedEnd ? toMinutes(t.plannedEnd) - toMinutes(t.plannedStart) : 60;
      if (id) onPlan?.(id, day, start, fromMinutes(Math.min(at.min + keep, 23 * 60 + 59)));
      return;
    }
    if (g.kind === 'block') {
      const b = blocks.find((x) => x.id === g.id);
      if (b && !(b.plannedOn === day && b.plannedStart === start)) onPlan?.(g.id, day, start, end);
      return;
    }
    const m = meetings.find((x) => x.id === g.id);
    if (!m || (m.date === day && m.start === start)) return;
    void run((r) => r.updateMeeting(g.id, { date: day, start, end }), { success: `Moved to ${formatDayLong(day)} at ${start}` });
  };

  const cols = `56px repeat(${days.length}, minmax(0, 1fr))`;
  // Two at the same time in a week's column leave room for a title and no more; where they sit says when.
  const tight = (lanes: number) => lanes > 1 && days.length > 1;
  return (
    // Seven days need room: on a narrow screen the week scrolls sideways instead of squeezing every day to a sliver.
    <Card className="overflow-x-auto">
    <div className={cn(days.length > 1 && 'min-w-[720px]')}>
      {/* Day headers */}
      <div className="grid border-b border-line" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((d) => {
          const h = holiday(d);
          return (
            <div key={d} className="@container min-w-0 border-l border-line px-2.5">
              <div className="flex min-h-10 flex-wrap content-center items-center gap-x-1.5">
                <span className={cn('text-small', d === today ? 'font-medium text-accent-ink' : 'text-ink-3')}>{formatWeekdayShort(d)}</span>
                <span className={cn('num text-body font-semibold', d === today ? 'flex size-6 items-center justify-center rounded-full bg-accent text-on-accent' : weekday(d) >= 6 || h ? 'text-ink-3' : 'text-ink')}>{parts(d)[2]}</span>
                {h && <span className="min-w-0 flex-1 truncate text-caption text-ink-3 @max-[9rem]:flex-none @max-[9rem]:basis-full @max-[9rem]:pb-1.5 @max-[9rem]:text-micro" title={`${h}, public holiday`}>{h}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {/* Tasks: they belong to a day, not a time */}
      <div className="grid border-b border-line" style={{ gridTemplateColumns: cols }}>
        <div className="px-2 py-[7px] text-right text-caption text-ink-3">Tasks</div>
        {days.map((d) => (
          <div key={d}
            onDragOver={(e) => { if (e.dataTransfer.types.includes('text/ledger-task')) { e.preventDefault(); setTaskDropTarget(d); } }}
            onDragLeave={() => setTaskDropTarget(null)}
            onDrop={(e) => onTaskDrop(e, d)}
            className={cn('flex max-h-40 min-h-9 min-w-0 flex-col gap-0.5 overflow-y-auto border-l border-line p-1', taskDropTarget === d && 'bg-accent-soft ring-2 ring-accent/40 ring-inset')}>
            {taskCell(d)}
          </div>
        ))}
      </div>
      {/* Hours */}
      <div ref={scroller} className="relative max-h-[calc(100vh-306px)] min-h-[420px] overflow-y-auto" aria-label="Meetings by time of day">
        <div className="grid" style={{ gridTemplateColumns: cols, height: 24 * HOUR_PX }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, i) => (
              <span key={i} className="num absolute right-2 -translate-y-1/2 text-caption text-ink-3" style={{ top: (i + 1) * HOUR_PX }}>{fromMinutes((i + 1) * 60)}</span>
            ))}
          </div>
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const dayBlocks = blocksByDay.get(d) ?? [];
            // Meetings and blocks share the day: overlapping ones sit side by side.
            const lanes = layoutDay([...list, ...dayBlocks.map((b) => ({ id: `b:${b.id}`, start: b.plannedStart!, end: b.plannedEnd! }))]);
            const weekend = weekday(d) >= 6;
            return (
              <div key={d} role="group" aria-label={`${formatDayLong(d)}: ${list.length} meeting${list.length === 1 ? '' : 's'}`}
                onClick={(e) => book(e, d)}
                onMouseMove={(e) => { if (e.target === e.currentTarget) setHover({ day: d, min: Math.floor(minuteAt(e, e.currentTarget) / 30) * 30 }); else setHover(null); }}
                onMouseLeave={() => setHover(null)}
                onDragOver={(e) => onDragOver(e, d)} onDragLeave={() => setDropAt((x) => (x?.day === d ? null : x))} onDrop={(e) => onDrop(e, d)}
                className={cn('relative cursor-pointer border-l border-line', (weekend || holiday(d)) && 'bg-canvas/50')}
                style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, color-mix(in srgb, var(--c-line) 75%, transparent) ${HOUR_PX - 1}px, color-mix(in srgb, var(--c-line) 75%, transparent) ${HOUR_PX}px)` }}>
                {hover?.day === d && !dropAt && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-1 rounded-md border border-dashed border-accent/50 bg-accent-soft/40 px-1.5 text-caption text-accent-ink"
                    style={{ top: (hover.min / 60) * HOUR_PX, height: HOUR_PX - 2 }}>
                    <span className="num">{fromMinutes(hover.min)}</span> New meeting
                  </div>
                )}
                {dropAt?.day === d && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-1 rounded-md border-2 border-accent bg-accent-soft/60"
                    style={{ top: (dropAt.min / 60) * HOUR_PX, height: Math.max(18, (dropAt.len / 60) * HOUR_PX - 2) }}>
                    <span className="num px-1.5 text-caption text-accent-ink">{fromMinutes(dropAt.min)}</span>
                  </div>
                )}
                {list.map((m) => {
                  const pos = lanes.get(m.id) ?? { lane: 0, lanes: 1 };
                  const len = durationMinutes(m);
                  // Under 75 minutes the time sits beside the title, leaving a line for the client.
                  const short = len < 75;
                  const client = m.clientId ? clientById.get(m.clientId)?.name : null;
                  return (
                    <button key={m.id} draggable
                      onDragStart={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        grab.current = { kind: 'meeting', id: m.id, offset: snap(((e.clientY - rect.top) / HOUR_PX) * 60), len };
                        e.dataTransfer.setData('text/ledger-meeting', m.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => { grab.current = null; setDropAt(null); }}
                      onClick={(e) => { e.stopPropagation(); ui.openMeeting({ mode: 'edit', id: m.id }); }}
                      title={`${m.start}–${m.end} ${m.title}${client ? ` · ${client}` : ''}${m.location ? ` · ${m.location}` : ''}`}
                      aria-label={`${m.title}, ${m.start} to ${m.end}${client ? `, ${client}` : ''}. Open meeting`}
                      className={cn(block, len < 60 ? 'py-0.5' : 'py-1', 'bg-accent-soft before:bg-accent')}
                      style={{
                        top: (toMinutes(m.start) / 60) * HOUR_PX + 1,
                        height: Math.max(18, (len / 60) * HOUR_PX - 2),
                        left: `calc(${(pos.lane / pos.lanes) * 100}% + 2px)`,
                        width: `calc(${100 / pos.lanes}% - 4px)`,
                      }}>
                      <span className={cn('flex min-w-0', short ? 'items-baseline gap-1.5' : 'flex-col gap-0.5')}>
                        <span className="truncate font-semibold">{m.title}</span>
                        {!(tight(pos.lanes) && short) && <span className={cn('num shrink-0 text-caption text-accent-ink', short && '@max-[7rem]:hidden')}>{m.start}{!short && `–${m.end}`}</span>}
                      </span>
                      {len >= 45 && client && <span className="truncate text-caption text-ink-2">{client}</span>}
                      {len >= 75 && m.location && <span className="flex min-w-0 items-center gap-1 truncate text-caption text-ink-3"><MapPin className="size-3 shrink-0" />{m.location}</span>}
                    </button>
                  );
                })}
                {dayBlocks.map((b) => {
                  const pos = lanes.get(`b:${b.id}`) ?? { lane: 0, lanes: 1 };
                  const len = toMinutes(b.plannedEnd!) - toMinutes(b.plannedStart!);
                  const client = clientById.get(b.clientId)?.name;
                  const finished = !isOpen(b.status);
                  return (
                    <button key={`b:${b.id}`} draggable
                      onDragStart={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        grab.current = { kind: 'block', id: b.id, offset: snap(((e.clientY - rect.top) / HOUR_PX) * 60), len };
                        e.dataTransfer.setData('text/ledger-block', b.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => { grab.current = null; setDropAt(null); }}
                      onClick={(e) => { e.stopPropagation(); ui.openTask(b.id); }}
                      title={`${b.plannedStart}–${b.plannedEnd} Time for: ${b.title}${client ? ` · ${client}` : ''}`}
                      aria-label={`Time set aside for ${b.title}, ${b.plannedStart} to ${b.plannedEnd}${client ? `, ${client}` : ''}. Open task`}
                      // Hatched, so time for a task never looks like a meeting with someone.
                      className={cn(block, len < 60 ? 'py-0.5' : 'py-1', 'border border-line-strong bg-surface bg-[repeating-linear-gradient(135deg,var(--c-sunken)_0_5px,transparent_5px_10px)] before:bg-ink-3', finished && 'opacity-55')}
                      style={{
                        top: (toMinutes(b.plannedStart!) / 60) * HOUR_PX + 1,
                        height: Math.max(18, (len / 60) * HOUR_PX - 2),
                        left: `calc(${(pos.lane / pos.lanes) * 100}% + 2px)`,
                        width: `calc(${100 / pos.lanes}% - 4px)`,
                      }}>
                      <span className={cn('flex min-w-0', len < 75 ? 'items-baseline gap-1.5' : 'flex-col gap-0.5')}>
                        <span className={cn('truncate font-semibold', finished && 'line-through')}>{b.title}</span>
                        {!(tight(pos.lanes) && len < 75) && <span className={cn('num shrink-0 text-caption text-ink-3', len < 75 && '@max-[7rem]:hidden')}>{b.plannedStart}{len >= 75 && `–${b.plannedEnd}`}</span>}
                      </span>
                      {len >= 45 && client && <span className="truncate text-caption text-ink-2">{client}</span>}
                    </button>
                  );
                })}
                {d === today && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (now / 60) * HOUR_PX }}>
                    <span className="-ml-1 size-2 rounded-full bg-danger" /><span className="h-px flex-1 bg-danger" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
    </Card>
  );
}
