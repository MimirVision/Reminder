// The season plan: every client's closing work as a bar across the weeks, against what a week holds, with each of
// the client's deadlines as a diamond (filled when done, red when late), today, and the weeks with public holidays.
// Ledger can plan it for you (earliest deadline first, around Easter and the weeks you have already planned); drag a
// bar to move it, drag its end to make it longer, or use the arrow keys on it. Zoom from a month to the whole season.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CalendarRange, RefreshCw, Wand2 } from 'lucide-react';
import { useStore } from '../../data/store';
import { addDays, diffDays, isoWeek, maxDate, startOfWeek, type ISODate } from '../../lib/dates';
import { holidayName } from '../../lib/holidays';
import { autoPlan, defaultHours, planWindow, weekCapacity, weekLoad, weeksBetween, type MilestoneView } from '../../lib/yearEnd';
import { PHONE, useMedia } from '../../lib/media';
import { ClientAvatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Segmented } from '../../ui/field';
import { Confirm } from '../../ui/overlay';
import { EmptyState } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { dayMonth, STATE_LABEL } from './bits';
import type { Season, SeasonRow } from './useSeason';

type Zoom = 'month' | 'quarter' | 'season';
const COLS: Record<Zoom, number> = { month: 96, quarter: 46, season: 24 };
const ZOOM_KEY = 'ledger-plan-zoom';
const readZoom = (): Zoom => { try { const z = localStorage.getItem(ZOOM_KEY); return z === 'month' || z === 'season' ? z : 'quarter'; } catch { return 'quarter'; } };
const monthName = (d: ISODate) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

export function usePlanner(season: Season) {
  const { calendar } = useStore();
  const toast = useToast();
  const { rows, settings, year, today } = season;
  const live = (r: SeasonRow) => { const c = r.views.find((v) => v.key === 'closing'); return !!c && (c.state === 'todo' || c.state === 'doing'); };
  /** Plans the clients without a week (or everyone), earliest deadline first. */
  return async (mode: 'rest' | 'all') => {
    const todo = rows.filter((r) => live(r) && (mode === 'all' || !r.data.plannedWeek));
    if (!todo.length) { toast.show('Every client has a week already.'); return; }
    const fixed = mode === 'all' ? [] : rows.filter((r) => r.data.plannedWeek).map((r) => ({ week: r.data.plannedWeek!, weeks: r.data.planWeeks, hours: r.data.estHours ?? defaultHours(r.data.profile) }));
    const plan = autoPlan(todo.map((r) => {
      const w = planWindow(year, settings, r.views);
      return { clientId: r.client.id, name: r.client.name, hours: r.data.estHours ?? defaultHours(r.data.profile), earliest: maxDate(w.earliest, today), latest: w.latest };
    }), { capacity: settings.capacity, cal: calendar === 'none' ? 'NO' : calendar, fixed });
    const by = new Map(plan.map((p) => [p.clientId, p]));
    const ok = await season.updateMany(todo.map((r) => r.client), (d, c) => ({ ...d, plannedWeek: by.get(c.id)!.week, planWeeks: by.get(c.id)!.weeks }));
    if (!ok) return;
    const tight = plan.filter((p) => p.late || p.overbooked).length;
    toast.show(`Planned ${plan.length} client${plan.length === 1 ? '' : 's'}${tight ? `. ${tight} don’t fit before their target: they’re marked.` : '.'}`);
  };
}

export function PlanView({ season, onOpen }: { season: Season; onOpen: (r: SeasonRow) => void }) {
  const { calendar } = useStore();
  const { rows, settings, year, today } = season;
  const plan = usePlanner(season);
  const [confirm, setConfirm] = useState(false);
  const [zoom, setZoomState] = useState<Zoom>(readZoom);
  const setZoom = (z: Zoom) => { setZoomState(z); try { localStorage.setItem(ZOOM_KEY, z); } catch { /* the choice just isn't remembered */ } };
  const COL = COLS[zoom];
  // The names stay put while the weeks scroll: narrower on a phone, so there are weeks to see.
  const NAMES = useMedia(PHONE) ? 136 : 284;
  const cal = calendar === 'none' ? 'NO' : calendar;
  const scroller = useRef<HTMLDivElement>(null);

  // From the new year (or the earliest planned week) to a fortnight past the last planned week or the last deadline.
  // A season seen from before the new year starts with this week, so today is on it.
  const thisWeekStart = startOfWeek(today);
  const seasonStart = startOfWeek(`${year + 1}-01-01`);
  const first = rows.reduce((m, r) => (r.data.plannedWeek && r.data.plannedWeek < m ? r.data.plannedWeek : m),
    thisWeekStart < seasonStart && diffDays(seasonStart, thisWeekStart) <= 70 ? thisWeekStart : seasonStart);
  const lastPlanned = rows.reduce((m, r) => (r.data.plannedWeek ? maxDate(m, addDays(r.data.plannedWeek, 7 * (r.data.planWeeks - 1))) : m), `${year + 1}-04-30`);
  const lastDue = rows.reduce((m, r) => r.views.reduce((mm, v) => (v.state !== 'na' ? maxDate(mm, v.due.date) : mm), m), lastPlanned);
  const weeks = useMemo(() => weeksBetween(first, addDays(maxDate(lastPlanned, lastDue), 14)), [first, lastPlanned, lastDue]);
  const load = useMemo(() => weekLoad(rows.map((r) => ({ week: r.data.plannedWeek, weeks: r.data.planWeeks, hours: r.data.estHours ?? defaultHours(r.data.profile) }))), [rows]);
  const capOf = (w: ISODate) => weekCapacity(w, settings.capacity, cal);
  const holidayIn = (w: ISODate) => Array.from({ length: 5 }, (_, i) => holidayName(addDays(w, i), cal)).find(Boolean) ?? null;
  const totalHours = rows.reduce((s, r) => s + (r.data.estHours ?? defaultHours(r.data.profile)), 0);
  const closingTarget = rows[0] ? planWindow(year, settings, rows[0].views).latest : `${year + 1}-04-15`;
  const available = weeksBetween(maxDate(first, startOfWeek(today)), closingTarget).reduce((s, w) => s + capOf(w), 0);
  const overWeeks = weeks.filter((w) => (load.get(w) ?? 0) > capOf(w) + 0.01).length;
  const unplanned = rows.filter((r) => !r.data.plannedWeek && r.views.some((v) => v.key === 'closing' && (v.state === 'todo' || v.state === 'doing'))).length;
  const peak = Math.max(settings.capacity, ...weeks.map((w) => load.get(w) ?? 0));
  const thisWeek = startOfWeek(today);
  const todayX = ((diffDays(today, weeks[0]) + 0.5) / 7) * COL;
  const holidays = useMemo(() => new Set(weeks.filter((w) => Array.from({ length: 5 }, (_, i) => holidayName(addDays(w, i), cal)).some(Boolean))), [weeks, cal]);

  // Open on this week (or the season's start), a little in from the left edge, and again after zooming.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const i = Math.max(0, weeks.indexOf(thisWeek));
    el.scrollLeft = Math.max(0, (i - 1) * COL);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the zoom changes (and on first show)

  if (!rows.length) return <EmptyState icon={CalendarRange} title="No clients in the season" />;

  return (
    <section aria-label="Season plan" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
        <p className="num text-small text-ink-2">
          <span className="font-medium text-ink">{Math.round(totalHours)} h</span> of work,{' '}
          <span className="font-medium text-ink">{Math.round(available)} h</span> free until {dayMonth(closingTarget)} at {settings.capacity} h a week
          {overWeeks > 0 && <span className="font-medium text-danger"> · {overWeeks} week{overWeeks === 1 ? '' : 's'} overbooked</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Button variant="ghost" onClick={() => setConfirm(true)}><RefreshCw /> Re-plan everyone</Button>
          {unplanned > 0 && <Button onClick={() => void plan('rest')}><Wand2 /> Plan {unplanned} client{unplanned === 1 ? '' : 's'}</Button>}
          <Segmented label="Zoom" value={zoom} onChange={setZoom} options={[{ value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter' }, { value: 'season', label: 'Season' }]} />
        </div>
      </div>
      <Card>
        <div ref={scroller} className="relative overflow-x-auto">
          <div className="relative min-w-max">
            {/* What each week holds against your capacity. */}
            <div className="flex">
              <div className="sticky left-0 z-10 flex shrink-0 items-end border-r border-line bg-surface pb-1.5 pl-[18px] text-caption text-ink-3" style={{ width: NAMES }}>Hours a week</div>
              {weeks.map((w) => {
                const h = load.get(w) ?? 0, cap = capOf(w), over = h > cap + 0.01;
                return (
                  <div key={w} className={cn('relative flex h-[68px] shrink-0 flex-col justify-end pb-1', COL < 30 ? 'px-[3px]' : 'px-[5px]', w === thisWeek && 'bg-accent-soft/50')} style={{ width: COL }}
                    title={`Week ${isoWeek(w).week}: ${Math.round(h * 10) / 10} h planned of ${Math.round(cap * 10) / 10} h${holidayIn(w) ? ` (${holidayIn(w)})` : ''}`}>
                    <div className="absolute inset-x-0 border-t border-dashed border-line-strong" style={{ bottom: 4 + (cap / peak) * 44 }} />
                    <div className={cn('relative mx-auto w-full max-w-[24px] rounded-t-[4px] transition-[height]', over ? 'bg-danger' : h ? 'bg-accent/75' : '')} style={{ height: Math.max(h ? 2 : 0, (h / peak) * 44) }} />
                    {h > 0 && COL >= 30 && <span className={cn('num absolute top-1 right-0 left-0 text-center text-micro', over ? 'font-semibold text-danger' : 'text-ink-3')}>{Math.round(h)}</span>}
                  </div>
                );
              })}
            </div>
            <div className="flex border-b border-line bg-band">
              <div className="sticky left-0 z-10 shrink-0 self-stretch border-r border-line bg-band py-1.5 pl-[18px] text-caption font-medium text-ink-3" style={{ width: NAMES }}>Client</div>
              {weeks.map((w, i) => {
                const newMonth = i === 0 || w.slice(5, 7) !== addDays(w, -7).slice(5, 7);
                return (
                  <div key={w} className={cn('shrink-0 py-1.5 text-center', w === thisWeek && 'bg-accent-soft', newMonth && i > 0 && 'border-l border-line')} style={{ width: COL }}>
                    <span className={cn('num block text-micro font-medium', w === thisWeek ? 'text-accent-ink' : holidayIn(w) ? 'text-warn' : 'text-ink-2')} title={holidayIn(w) ?? undefined}>{COL < 30 ? isoWeek(w).week : `W${isoWeek(w).week}`}</span>
                    <span className="num block text-micro text-ink-3">{COL < 30 ? (newMonth ? monthName(w) : '') : COL > 60 ? `${dayMonth(w)}–${dayMonth(addDays(w, 4))}` : dayMonth(w)}</span>
                  </div>
                );
              })}
            </div>
            {rows.map((r) => <PlanRow key={r.client.id} row={r} season={season} weeks={weeks} thisWeek={thisWeek} col={COL} names={NAMES} holidays={holidays} onOpen={() => onOpen(r)} />)}
            {/* Today, across every row. */}
            {todayX > 0 && todayX < weeks.length * COL && <div aria-hidden className="pointer-events-none absolute top-[68px] bottom-0 z-[5] w-px bg-accent" style={{ left: NAMES + todayX }} />}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-[18px] py-2.5 text-caption text-ink-3">
          <span className="inline-flex items-center gap-1.5"><Diamond tone="done" /> Done</span>
          <span className="inline-flex items-center gap-1.5"><Diamond tone="todo" /> To do</span>
          <span className="inline-flex items-center gap-1.5"><Diamond tone="soon" /> Near</span>
          <span className="inline-flex items-center gap-1.5"><Diamond tone="late" /> Late</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 rounded bg-ink-3" /> Target for closing the books</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-[3px] bg-sunken" /> Public holiday in the week</span>
        </div>
      </Card>
      <p className="max-w-[92ch] text-caption leading-relaxed text-pretty text-ink-3">
        Drag a bar to move it, or its right edge to spread it over more weeks. Click an empty week to place a client there. With a bar focused, ← → move it and Shift + ← → change its length.
      </p>
      <Confirm open={confirm} onOpenChange={setConfirm} tone="primary" title="Re-plan every client?" confirmLabel="Re-plan"
        body="Every client whose books aren’t closed gets a new week, earliest deadline first, within your weekly hours. Weeks you set yourself are replaced."
        onConfirm={() => plan('all')} />
    </section>
  );
}

type DiamondTone = 'done' | 'todo' | 'soon' | 'late';
function Diamond({ tone, className }: { tone: DiamondTone; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-block size-[9px] shrink-0 rotate-45 rounded-[1.5px] border-[1.5px]',
      tone === 'done' ? 'border-ok bg-ok' : tone === 'late' ? 'border-danger bg-danger' : tone === 'soon' ? 'border-warn bg-surface' : 'border-ink-3 bg-surface', className)} />
  );
}
const toneOf = (v: MilestoneView): DiamondTone => (v.state === 'done' ? 'done' : v.overdue ? 'late' : v.daysLeft <= (v.def.kind === 'deadline' ? 21 : 10) ? 'soon' : 'todo');

function PlanRow({ row, season, weeks, thisWeek, col: COL, names, holidays, onOpen }: { row: SeasonRow; season: Season; weeks: ISODate[]; thisWeek: ISODate; col: number; names: number; holidays: Set<ISODate>; onOpen: () => void }) {
  const { data } = row;
  const closing = row.views.find((v) => v.key === 'closing');
  const closed = closing?.state === 'done' || closing?.state === 'na';
  const target = closing?.due.date ?? null;
  const [drag, setDrag] = useState<{ x: number; mode: 'move' | 'size'; dw: number } | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const idx = data.plannedWeek ? diffDays(data.plannedWeek, weeks[0]) / 7 : -1;
  const shift = drag?.mode === 'move' ? drag.dw : 0;
  const grow = drag?.mode === 'size' ? drag.dw : 0;
  const len = Math.max(1, data.planWeeks + grow);
  const finish = data.plannedWeek ? addDays(data.plannedWeek, 7 * (data.planWeeks - 1) + 4) : null;
  const lateFinish = !!(finish && target && finish > target && !closed);
  const hours = data.estHours ?? defaultHours(data.profile);

  const save = (week: ISODate | null, n = data.planWeeks) => season.update(row.client, (d) => ({ ...d, plannedWeek: week, planWeeks: Math.min(8, Math.max(1, n)) }));
  const down = (e: ReactPointerEvent, mode: 'move' | 'size') => {
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ x: e.clientX, mode, dw: 0 });
  };
  const move = (e: ReactPointerEvent) => { if (drag) setDrag({ ...drag, dw: Math.round((e.clientX - drag.x) / COL) }); };
  const up = () => {
    if (!drag || !data.plannedWeek) { setDrag(null); return; }
    if (drag.dw) {
      if (drag.mode === 'move') void save(addDays(data.plannedWeek, 7 * drag.dw));
      else void save(data.plannedWeek, data.planWeeks + drag.dw);
    }
    setDrag(null);
  };

  return (
    <div className="group flex border-b border-line/70 last:border-0 hover:bg-hover/40">
      <div className="sticky left-0 z-10 flex shrink-0 items-center gap-2.5 border-r border-line bg-surface pr-2 pl-[18px] group-hover:bg-[color-mix(in_srgb,var(--c-hover)_40%,var(--c-surface))]" style={{ width: names }}>
        <ClientAvatar id={row.client.id} name={row.client.name} className="max-md:hidden" />
        <button onClick={onOpen} title={row.client.name} className="min-w-0 flex-1 truncate text-left text-small font-medium hover:text-accent">{row.client.name}</button>
        <span className="flex shrink-0 items-center text-caption text-ink-3 max-md:hidden">
          <input type="number" min={0} max={500} step={0.5} value={data.estHours ?? ''} placeholder={String(defaultHours(data.profile))} aria-label={`Hours for ${row.client.name}`}
            onChange={(e) => void season.update(row.client, (d) => ({ ...d, estHours: e.target.value === '' ? null : Math.max(0, Math.min(500, Number(e.target.value))) }))}
            className="num h-6 w-9 [appearance:textfield] rounded border border-transparent bg-transparent px-1 text-right text-caption placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:text-ink [&::-webkit-inner-spin-button]:appearance-none" />
          <span aria-hidden>h</span>
        </span>
      </div>
      <div ref={trackRef} className="relative flex h-10" onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        {weeks.map((w) => (
          <button key={w} tabIndex={-1} aria-hidden onClick={() => !closed && void save(w)}
            className={cn('h-full shrink-0 border-r border-line/50', w === thisWeek ? 'bg-accent-soft/50' : holidays.has(w) && 'bg-sunken/80', !closed && 'hover:bg-accent-soft')} style={{ width: COL }} />
        ))}
        {/* Each step's date: a diamond, filled when done, red when late. */}
        {row.views.filter((v) => v.state !== 'na' && v.due.date >= weeks[0]).map((v) => (
          <span key={v.key} role="img" aria-label={`${v.label}: ${dayMonth(v.due.date)}, ${v.overdue ? 'late' : STATE_LABEL[v.state].toLowerCase()}`}
            title={`${v.def.short} · ${dayMonth(v.due.date)} · ${v.overdue ? 'Late' : STATE_LABEL[v.state]}`}
            className="absolute bottom-0 z-[1] flex h-3.5 w-3.5 -translate-x-1/2 items-center justify-center" style={{ left: ((diffDays(v.due.date, weeks[0]) + 0.5) / 7) * COL }}>
            <Diamond tone={toneOf(v)} />
          </span>
        ))}
        {target && <div className="pointer-events-none absolute inset-y-1.5 w-[2px] rounded bg-ink-3/70" style={{ left: ((diffDays(target, weeks[0]) + 0.5) / 7) * COL }} title={`Target ${dayMonth(target)}`} />}
        {data.plannedWeek && idx + shift >= -len && (
          <button
            aria-label={`${row.client.name}: week ${isoWeek(data.plannedWeek).week}${data.planWeeks > 1 ? ` to ${isoWeek(addDays(data.plannedWeek, 7 * (data.planWeeks - 1))).week}` : ''}, ${hours} hours`}
            onPointerDown={(e) => !closed && down(e, 'move')}
            onKeyDown={(e) => {
              if (closed || !data.plannedWeek) return;
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                const d = e.key === 'ArrowLeft' ? -1 : 1;
                if (e.shiftKey) void save(data.plannedWeek, data.planWeeks + d); else void save(addDays(data.plannedWeek, 7 * d));
              }
              if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void save(null); }
            }}
            className={cn('absolute top-1.5 bottom-1.5 flex touch-none items-center overflow-hidden rounded-md px-2 text-left text-caption font-medium shadow-soft select-none',
              closed ? 'bg-ok-soft text-ok' : lateFinish ? 'bg-danger-strong text-white' : 'bg-accent text-on-accent', !closed && 'cursor-grab active:cursor-grabbing', drag && 'opacity-90 ring-2 ring-accent/40')}
            style={{ left: (idx + shift) * COL + 2, width: len * COL - 4 }}>
            <span className="num truncate">{hours} h</span>
            {!closed && <span onPointerDown={(e) => down(e, 'size')} className="absolute inset-y-0 right-0 w-2.5 cursor-ew-resize" aria-hidden />}
          </button>
        )}
      </div>
    </div>
  );
}
