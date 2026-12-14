// The top of the season: how far it has come, the next deadlines counting down, and the whole season as a road from
// December to the autumn with every step on it.
import { useMemo } from 'react';
import { AlarmClock, Flag } from 'lucide-react';
import { addDays, diffDays, type ISODate } from '../../lib/dates';
import { formatMonth } from '../../lib/format';
import { MILESTONE, onDay, type DeadlineSummary, type MilestoneKey } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Popover } from '../../ui/overlay';
import { ANY_PROFILE, Bar, dayMonth, daysText, ProgressRing, RiskDot } from './bits';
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

export function Hero({ season, onPick }: { season: Season; onPick: (key: MilestoneKey) => void }) {
  const { today } = season;
  const { steps, ratio, finished, notStarted, underWay, risk, hours, doneHours, upcoming: all } = seasonTotals(season);
  const upcoming = all.slice(0, 3);
  const line = useMemo(() => paceLine(season), [season]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,2fr)]">
      <section aria-label="How far the season has come"
        className="flex items-center gap-5 rounded-2xl border border-line bg-[radial-gradient(130%_140%_at_0%_0%,var(--c-accent-soft),var(--c-surface)_62%)] p-5">
        <ProgressRing ratio={ratio}>
          <span className="num text-[24px] leading-none font-semibold tracking-[-0.02em]">{Math.round(ratio * 100)}%</span>
          <span className="mt-1 text-[11px] text-ink-3">of all steps</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="num text-[12.5px] text-ink-3"><span className="font-semibold text-ink">{steps.done}</span> of {steps.total} steps done</p>
          {line && <p className={cn('mt-0.5 text-[12px] font-medium', line.tone === 'ok' ? 'text-ok' : line.tone === 'warn' ? 'text-warn' : 'text-ink-2')}>{line.text}</p>}
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[['Finished', finished], ['Under way', underWay], ['Not started', notStarted]].map(([l, n]) => (
              <div key={l as string} className="flex flex-col-reverse rounded-lg bg-surface/80 px-1 py-2 ring-1 ring-line/70">
                <dt className="text-[11px] leading-tight text-ink-3">{l}</dt>
                <dd className="num text-[17px] font-semibold">{n}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2">
            <span className="inline-flex items-center gap-1.5"><RiskDot level="late" /> <span className="num font-medium">{risk.late}</span> late</span>
            <span className="inline-flex items-center gap-1.5"><RiskDot level="watch" /> <span className="num font-medium">{risk.watch}</span> to watch</span>
            {hours > 0 && <span className="num ml-auto text-ink-3" title="Estimated hours of the clients whose books are closed, of all">{doneHours}/{hours} h</span>}
          </p>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {upcoming.length ? upcoming.map((s) => <Countdown key={s.key} s={s} today={today} onPick={onPick} />) : (
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-5 text-[13px] text-ink-2 sm:col-span-3">
            <Flag className="size-5 text-ok" /> Every statutory deadline this season is done.
          </div>
        )}
      </section>
    </div>
  );
}

function Countdown({ s, today, onPick }: { s: DeadlineSummary; today: ISODate; onPick: (key: MilestoneKey) => void }) {
  const first = s.open[0].due;
  const days = diffDays(first, today);
  const late = days < 0;
  const left = s.total - s.done;
  return (
    <button onClick={() => onPick(s.key)}
      className={cn('group flex flex-col rounded-2xl border bg-surface p-4 text-left transition-[border-color,box-shadow] hover:shadow-pop focus-visible:shadow-pop',
        late ? 'border-danger/40' : days <= 21 ? 'border-warn/40' : 'border-line')}>
      <span className="flex items-center gap-1.5 text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">
        <AlarmClock className={cn('size-3.5', late ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink-3')} /> {s.def.short}
      </span>
      <span className={cn('num mt-2 text-[26px] leading-none font-semibold tracking-[-0.02em]', late ? 'text-danger' : 'text-ink')}>
        {days === 0 ? 'Today' : late ? `${-days}d late` : `${days} days`}
      </span>
      <span className="num mt-1.5 text-[12px] text-ink-3">{dayMonth(first)} {first.slice(0, 4)}{s.moved && first === s.date ? ' · moved from the weekend' : ''}</span>
      <span className="mt-auto pt-3">
        <span className="mb-1.5 flex items-baseline justify-between text-[12px]"><span className="text-ink-2"><span className="num font-semibold text-ink">{left}</span> of {s.total} left</span><span className="text-[11.5px] text-ink-3 group-hover:text-accent">Show</span></span>
        <Bar done={s.done} total={s.total} tone={late ? 'warn' : 'ok'} />
      </span>
    </button>
  );
}

/** The season from December to the end of November, with each step where its date falls. */
export function Road({ season, onPick, clientName }: { season: Season; onPick: (key: MilestoneKey) => void; clientName: (id: string) => string }) {
  const { year, today, summary, settings } = season;
  const start = `${year}-12-01`, end = `${year + 1}-11-30`;
  const span = diffDays(end, start);
  const pct = (d: ISODate) => Math.min(100, Math.max(0, (diffDays(d, start) / span) * 100));
  const at = (d: ISODate) => `${pct(d)}%`;
  // Flags centre on their date, except at the ends, where they lean inward instead of being cut off.
  const lean = (d: ISODate) => `translateX(${pct(d) < 5 ? -12 : pct(d) > 93 ? -88 : -50}%)`;
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(year, 11 + i, 1)).toISOString().slice(0, 10); return d; }), [year]);
  // Steps close together share a flag.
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

  return (
    <section className="rounded-2xl border border-line bg-surface px-5 pt-4 pb-3" aria-label="The season">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[13px] font-semibold">The season</h2>
        <span className="text-[11.5px] text-ink-3">December {year} – November {year + 1}</span>
      </div>
      <div className="-mx-5 overflow-x-auto px-5">
        <div className="relative mt-2 h-[150px] min-w-[760px]">
          {/* The closing window: from your earliest start to the target for closing the books. */}
          <div className="absolute top-[68px] h-[14px] rounded-full bg-accent-soft" style={{ left: at(closingFrom), width: `calc(${at(closingTo)} - ${at(closingFrom)})` }} title="Closing the books" />
          <div className="absolute top-[74px] right-0 left-0 h-[2px] rounded-full bg-line-strong" />
          {months.map((m) => (
            <div key={m} className="absolute top-[86px] -translate-x-1/2 text-[10.5px] text-ink-3" style={{ left: at(addDays(m, 14)) }}>
              {formatMonth(m).slice(0, 3)}
            </div>
          ))}
          {months.map((m) => <div key={`t${m}`} className="absolute top-[70px] h-[10px] w-px bg-line-strong" style={{ left: at(m) }} />)}
          {inSeason && (
            <div className="absolute top-[4px] bottom-[18px] w-0 border-l-2 border-dashed border-accent" style={{ left: at(today) }}>
              <span className="absolute bottom-0 left-1 rounded bg-accent px-1 text-[10px] font-medium text-on-accent">Today</span>
            </div>
          )}
          {groups.map((g, i) => {
            const up = i % 2 === 0;
            const done = g.items.every((s) => s.done === s.total);
            const overdue = g.items.some((s) => s.overdue > 0);
            return (
              <div key={g.date} className="absolute" style={{ left: at(g.date), top: up ? 0 : 98, transform: lean(g.date) }}>
                <Popover align="center" trigger={
                  <button className={cn('flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1 text-center transition-colors hover:bg-hover', !up && 'flex-col-reverse')}>
                    <span className="flex flex-col items-center leading-tight">
                      {g.items.map((s) => (
                        <span key={s.key} className={cn('text-[11px] font-medium whitespace-nowrap', s.done === s.total ? 'text-ok' : s.overdue ? 'text-danger' : 'text-ink-2')}>
                          {s.def.short} <span className="num text-ink-3">{s.done}/{s.total}</span>
                        </span>
                      ))}
                    </span>
                    <span className={cn('mt-0.5 size-3 rounded-full border-2', done ? 'border-ok bg-ok' : overdue ? 'border-danger bg-danger-soft' : 'border-accent bg-surface')} />
                  </button>
                }>
                  <div className="w-72 p-3">
                    {g.items.map((s) => (
                      <div key={s.key} className="mb-3 last:mb-0">
                        <button onClick={() => onPick(s.key)} className="flex w-full items-baseline justify-between gap-2 text-left hover:text-accent">
                          <span className="text-[12.5px] font-semibold">{MILESTONE[s.key].label(ANY_PROFILE)}</span>
                          <span className="num shrink-0 text-[11.5px] text-ink-3">{dayMonth(s.date)}</span>
                        </button>
                        <p className="text-[11.5px] text-ink-3">{s.def.kind === 'deadline' ? 'Deadline' : 'Your target'} · {s.done} of {s.total} done{s.date >= today ? ` · ${daysText(diffDays(s.date, today))}` : ''}</p>
                        {s.open.length > 0 && (
                          <p className="mt-1 line-clamp-3 text-[12px] text-ink-2">Left: {s.open.map((o) => clientName(o.clientId)).join(', ')}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </Popover>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
