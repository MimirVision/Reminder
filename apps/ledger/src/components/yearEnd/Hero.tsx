// The top of the season: how far it has come, the next deadlines counting down, and the whole season as a road from
// December to the autumn with every step on it.
import { useEffect, useMemo, useRef } from 'react';
import { CircleCheckBig } from 'lucide-react';
import { diffDays, type ISODate } from '../../lib/dates';
import { formatDayShort, formatMonth } from '../../lib/format';
import { MILESTONE, onDay, type DeadlineSummary, type MilestoneKey } from '../../lib/yearEnd';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Bar, Ring } from '../../ui/meter';
import { Popover } from '../../ui/overlay';
import { ANY_PROFILE, dayMonth, daysText, Panel, pct } from './bits';
import { paceLine } from './Insights';
import type { Season } from './useSeason';

/** The season in numbers: steps, clients finished, under way and not started, the risk and the hours. */
export function seasonTotals(season: Season) {
  const { rows, summary } = season;
  const steps = rows.reduce((a, r) => ({ done: a.done + r.progress.done, total: a.total + r.progress.total }), { done: 0, total: 0 });
  const finished = rows.filter((r) => r.progress.total > 0 && r.progress.done === r.progress.total).length;
  const notStarted = rows.filter((r) => r.progress.done === 0 && !r.views.some((v) => v.state === 'doing')).length;
  const risk = { late: rows.filter((r) => r.risk.level === 'late').length, watch: rows.filter((r) => r.risk.level === 'watch').length };
  const hours = rows.reduce((s, r) => s + (r.data.estHours ?? 0), 0);
  const doneHours = rows.reduce((s, r) => s + (r.views.find((v) => v.key === 'closing')?.state === 'done' ? r.data.estHours ?? 0 : 0), 0);
  // The next statutory deadlines that still have clients left, overdue first.
  const upcoming = summary.filter((s) => s.def.kind === 'deadline' && s.open.length).sort((a, b) => a.open[0].due.localeCompare(b.open[0].due));
  return { steps, ratio: steps.total ? steps.done / steps.total : 0, finished, notStarted, underWay: rows.length - finished - notStarted, risk, hours, doneHours, upcoming };
}

const tone = (days: number) => (days < 0 ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink');
const Dot = () => <span aria-hidden className="text-ink-3 max-sm:hidden">·</span>;

/** The season in one line, under the page's title: the same on every tab, so the numbers are never out of sight. */
export function SeasonLine({ season, overview }: { season: Season; overview?: boolean }) {
  const t = seasonTotals(season);
  const line = useMemo(() => paceLine(season), [season]);
  const next = t.upcoming[0];
  const days = next ? diffDays(next.open[0].due, season.today) : 0;
  const n = season.rows.length;
  return (
    <div role="group" aria-label="The season so far" className="flex flex-wrap items-center gap-x-4 gap-y-0.5 sm:gap-x-2">
      {overview ? <>
        <span><span className="num">{n}</span> client{n === 1 ? '' : 's'} in the season</span>
        {line && <><Dot /><span className={cn(line.tone === 'ok' ? 'text-ok' : line.tone === 'warn' ? 'text-warn' : '')}>{line.text}</span></>}
      </> : <>
        <span className="inline-flex items-center gap-2">
          <Ring value={t.steps.done} total={t.steps.total} size={16} stroke={3} />
          <span><span className="num font-medium text-ink">{t.steps.done}</span> of <span className="num">{t.steps.total}</span> steps done</span>
        </span>
        {t.risk.late > 0 && <><Dot /><span className="font-medium text-danger">{t.risk.late} client{t.risk.late === 1 ? '' : 's'} late</span></>}
        {t.risk.watch > 0 && <><Dot /><span className="text-warn">{t.risk.watch} to keep an eye on</span></>}
        {next && <><Dot /><span>Next<span className="max-sm:hidden"> deadline</span>: <span className="font-medium text-ink" lang="nb">{next.def.short}</span> <span className={cn('num', days <= 21 && tone(days))}>{daysText(days)}</span></span></>}
      </>}
    </div>
  );
}

export function Hero({ season, onPick, onRisk }: { season: Season; onPick: (key: MilestoneKey) => void; onRisk: () => void }) {
  const { today } = season;
  const { steps, ratio, finished, notStarted, underWay, risk, hours, doneHours, upcoming: all } = seasonTotals(season);
  const upcoming = all.slice(0, 3);
  const states = [{ label: 'Finished', n: finished, dot: 'bg-ok' }, { label: 'Under way', n: underWay, dot: 'bg-accent' }, { label: 'Not started', n: notStarted, dot: 'bg-control' }];

  return (
    <Card><div className={cn('grid grid-cols-1 gap-px bg-line', upcoming.length ? 'lg:grid-cols-[minmax(320px,1.35fr)_minmax(0,3fr)]' : 'lg:grid-cols-2')}>
      <section aria-label="How far the season has come" className="flex items-center gap-6 bg-surface px-[18px] py-5">
        <Ring value={steps.done} total={steps.total} size={104} stroke={9} label={`${steps.done} of ${steps.total} steps done`}>
          <span className="num text-display leading-none font-semibold">{pct(ratio)}</span>
          <span className="num mt-1 text-caption text-ink-3">{steps.done}/{steps.total} steps</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <dl className="flex flex-col gap-1.5">
            {states.map((s) => (
              <div key={s.label} className="flex items-center gap-2 text-small">
                <span aria-hidden className={cn('size-2 shrink-0 rounded-full', s.dot)} />
                <dt className="flex-1 text-ink-2">{s.label}</dt>
                <dd className={cn('num font-semibold', s.n ? 'text-ink' : 'font-normal text-ink-3')}>{s.n}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-line pt-2.5 text-small">
            {risk.late || risk.watch ? (
              <button onClick={onRisk} className="font-medium hover:underline">
                {risk.late > 0 && <span className="text-danger">{risk.late} late</span>}
                {risk.late > 0 && risk.watch > 0 && <span className="text-ink-3"> · </span>}
                {risk.watch > 0 && <span className="text-warn">{risk.watch} to watch</span>}
              </button>
            ) : <span className="inline-flex items-center gap-1.5 text-ink-2"><CircleCheckBig className="size-3.5 text-ok" /> Everyone on track</span>}
            {hours > 0 && <span className="num text-ink-3" title="Estimated hours for the clients whose books are closed, of all of them">{doneHours} of {hours} h</span>}
          </div>
        </div>
      </section>
      {upcoming.length ? (
        <section aria-label="Next deadlines" className="grid grid-cols-1 gap-px bg-line sm:grid-cols-3">
          {upcoming.map((s) => <Countdown key={s.key} s={s} today={today} onPick={onPick} />)}
        </section>
      ) : (
        <div className="flex items-center justify-center gap-2.5 bg-surface p-5 text-body text-ink-2">
          <CircleCheckBig className="size-5 text-ok" /> Every statutory deadline this season is done.
        </div>
      )}
    </div></Card>
  );
}

function Countdown({ s, today, onPick }: { s: DeadlineSummary; today: ISODate; onPick: (key: MilestoneKey) => void }) {
  const first = s.open[0].due;
  const days = diffDays(first, today);
  const left = s.total - s.done;
  return (
    <button onClick={() => onPick(s.key)} title={`Show who has ${s.def.short} left`}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 bg-surface px-[18px] py-3.5 text-left transition-colors hover:bg-raised focus-visible:-outline-offset-2 sm:flex sm:flex-col sm:items-stretch sm:py-5">
      <span className="text-small font-medium text-ink-2" lang="nb">{s.def.short}</span>
      <span className={cn('num row-span-2 text-display leading-none font-semibold sm:mt-2', tone(days))}>
        {days === 0 ? 'Today' : <>{Math.abs(days)}<span className="ml-1.5 text-body font-medium tracking-normal text-ink-2">{Math.abs(days) === 1 ? 'day' : 'days'}{days < 0 && ' late'}</span></>}
      </span>
      <span className="num text-small text-ink-3 sm:mt-1.5">{formatDayShort(first)}{s.moved && first === s.date && <span className="sm:hidden xl:inline">, moved from the weekend</span>}</span>
      <span className="col-span-2 mt-2.5 flex items-center gap-3 sm:mt-auto sm:pt-4">
        <Bar value={s.done} total={s.total} tone={days < 0 ? 'danger' : 'ok'} className="flex-1" />
        <span className="num shrink-0 text-caption text-ink-3"><span className="font-medium text-ink">{left}</span> of {s.total} left</span>
      </span>
    </button>
  );
}

/** How high the road is (two steps' words under it, then the mark for today), and where the line runs from its top. */
const ROAD = 170, AXIS = 98;

/** The season from December to the end of November, with each step where its date falls. */
export function Road({ season, onPick, clientName }: { season: Season; onPick: (key: MilestoneKey) => void; clientName: (id: string) => string }) {
  const { year, today, summary, settings } = season;
  const start = `${year}-12-01`, end = `${year + 1}-11-30`;
  const span = diffDays(end, start);
  const share = (d: ISODate) => Math.min(100, Math.max(0, (diffDays(d, start) / span) * 100));
  const at = (d: ISODate) => `${share(d)}%`;
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, 11 + i, 1)).toISOString().slice(0, 10)), [year]);
  // Steps close together share a mark.
  const groups = useMemo(() => {
    const out: { date: ISODate; items: DeadlineSummary[] }[] = [];
    for (const s of [...summary].sort((a, b) => a.date.localeCompare(b.date))) {
      const last = out.at(-1);
      if (last && diffDays(s.date, last.date) <= 12) last.items.push(s);
      else out.push({ date: s.date, items: [s] });
    }
    return out;
  }, [summary]);
  const closingFrom = onDay(year + 1, settings.earliest);
  const closingTo = summary.find((s) => s.key === 'closing')?.date ?? onDay(year + 1, '04-15');
  const inSeason = today >= start && today <= end;
  // On a phone the road is wider than the screen: open where today is.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el && inSeason) el.scrollLeft = (share(today) / 100) * el.scrollWidth - el.clientWidth / 2;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when it is first shown

  return (
    <Panel title="The season" flush actions={<span className="text-small text-ink-3">December {year} to November {year + 1}</span>}>
      <div ref={box} className="relative overflow-x-auto px-[18px] pt-3 pb-4">
        <div className="relative min-w-[820px]" style={{ height: ROAD }}>
          {months.map((m, i) => (
            <span key={m} className={cn('absolute inset-y-0 border-l pl-2 text-caption text-ink-3', i === 0 ? 'border-transparent !pl-0' : 'border-line/80')} style={{ left: at(m) }}>{formatMonth(m).slice(0, 3)}</span>
          ))}
          {/* The time gone by, and the window for closing the books: from your earliest start to the target. */}
          <span className="absolute inset-x-0 h-[3px] rounded-full bg-track" style={{ top: AXIS - 1.5 }} />
          <span title={`Closing the books: ${dayMonth(closingFrom)} to ${dayMonth(closingTo)}`} className="absolute h-3 rounded-full bg-accent/15" style={{ top: AXIS - 6, left: at(closingFrom), width: `calc(${at(closingTo)} - ${at(closingFrom)})` }} />
          {today > start && <span className="absolute left-0 h-[3px] rounded-full bg-accent/55" style={{ top: AXIS - 1.5, width: at(today) }} />}
          {inSeason && (
            <span className="absolute top-5 bottom-0 w-px bg-accent" style={{ left: at(today) }}>
              <span className={cn('absolute bottom-0 rounded-full bg-accent px-1.5 py-px text-micro font-medium text-on-accent', share(today) > 90 ? 'right-1' : 'left-1')}>Today</span>
            </span>
          )}
          {groups.map((g, i) => {
            const up = i % 2 === 0;
            const done = g.items.every((s) => s.done === s.total);
            const overdue = g.items.some((s) => s.overdue > 0);
            // The mark sits on its date. At the ends its words lean inward instead of being cut off.
            const edge = share(g.date) < 5 ? 'start' : share(g.date) > 93 ? 'end' : 'mid';
            return (
              <div key={g.date} className="absolute" style={{
                left: at(g.date), ...(up ? { bottom: ROAD - AXIS - 7 } : { top: AXIS - 7 }),
                transform: `translateX(${edge === 'start' ? '-7px' : edge === 'end' ? 'calc(-100% + 7px)' : '-50%'})`,
              }}>
                <Popover label={g.items.map((s) => s.def.short).join(', ')} align="center" trigger={
                  <button className={cn('group flex rounded-md', up ? 'flex-col' : 'flex-col-reverse', edge === 'start' ? 'items-start' : edge === 'end' ? 'items-end' : 'items-center')}>
                    <span className={cn('-mx-1 flex flex-col gap-px bg-surface px-1 leading-tight', edge === 'start' ? 'items-start' : edge === 'end' ? 'items-end' : 'items-center')}>
                      {g.items.map((s) => (
                        <span key={s.key} className={cn('text-caption font-medium whitespace-nowrap group-hover:text-ink', s.done === s.total ? 'text-ok' : s.overdue ? 'text-danger' : 'text-ink-2')}>
                          <span lang="nb">{s.def.short}</span> <span className="num font-normal text-ink-3">{s.done}/{s.total}</span>
                        </span>
                      ))}
                    </span>
                    <span aria-hidden className={cn('my-[3px] h-2 w-px bg-line-strong', edge === 'start' ? 'ml-[6.5px]' : edge === 'end' && 'mr-[6.5px]')} />
                    <span className={cn('size-3.5 rounded-full border-[2.5px] ring-[3px] ring-surface transition-transform group-hover:scale-110', done ? 'border-ok bg-ok' : overdue ? 'border-danger bg-surface' : 'border-accent bg-surface')} />
                  </button>
                }>
                  <div className="flex w-72 flex-col divide-y divide-line/70">
                    {g.items.map((s) => (
                      <div key={s.key} className="px-3.5 py-3">
                        <button onClick={() => onPick(s.key)} className="flex w-full items-baseline justify-between gap-3 text-left hover:text-accent">
                          <span className="text-small font-semibold" lang="nb">{MILESTONE[s.key].label(ANY_PROFILE)}</span>
                          <span className="num shrink-0 text-caption text-ink-3">{dayMonth(s.date)}</span>
                        </button>
                        <p className="mt-0.5 text-caption text-ink-3">{s.def.kind === 'deadline' ? 'Deadline' : 'Your target'}{s.date >= today ? ` ${daysText(diffDays(s.date, today))}` : ''} · {s.done} of {s.total} done</p>
                        {s.open.length > 0 && <p className="mt-1.5 line-clamp-3 text-small text-ink-2">Left: {s.open.map((o) => clientName(o.clientId)).join(', ')}</p>}
                      </div>
                    ))}
                  </div>
                </Popover>
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}
