// How the season is going against last year's: the share of steps done week by week, each step now and on this day
// last year, how early each step was done last season, and the season by company form. Plain SVG and HTML; every mark
// has a hover/focus tooltip and each chart a table for screen readers. Colours: the accent for this season, ink-3 for
// last season (a reference, not a second category), status colours where the colour means early or late.
import { useMemo, useState } from 'react';
import { Gauge } from 'lucide-react';
import { addDays, diffDays, type ISODate } from '../../lib/dates';
import { formatMonth } from '../../lib/format';
import { averageMargin, byForm, seasonPace, vsLastYear } from '../../lib/yearEndStats';
import { MILESTONE } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Bar } from '../../ui/meter';
import { QuietLine } from '../../ui/states';
import { Legend, Tip, TipRow, useSize } from '../home/charts';
import { ANY_PROFILE, dayMonth, FormPill, Panel, pct } from './bits';
import type { Season } from './useSeason';

const NOW = 'var(--c-accent)';
const LAST = 'var(--c-ink-3)';

/** The pace of the season, and last season's, as one line chart. */
export function PaceChart({ season, height = 240 }: { season: Season; height?: number }) {
  const { year, today, rows } = season;
  const pace = useMemo(() => seasonPace(year, today, rows, rows.flatMap((r) => (r.prev ? [r.prev] : []))), [year, today, rows]);
  const [box, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<ISODate | null>(null);
  const start = `${year}-12-01`, end = `${year + 1}-11-30`, span = diffDays(end, start);
  const padL = 38, padR = 14, padT = 12, padB = 24;
  const W = Math.max(240, size.w), H = height;
  const x = (d: ISODate) => padL + (diffDays(d, start) / span) * (W - padL - padR);
  const y = (s: number) => padT + (1 - s) * (H - padT - padB);
  const path = (pts: { date: ISODate; share: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.share).toFixed(1)}`).join('');
  const nowLine = path(pace.now);
  const lastPt = pace.now.at(-1);
  const nowArea = lastPt ? `${nowLine}L${x(lastPt.date).toFixed(1)},${y(0)}L${x(start).toFixed(1)},${y(0)}Z` : '';
  const inSeason = today >= start && today <= end;
  // Hover snaps to a week, or to today.
  const stops = useMemo(() => {
    const s: ISODate[] = [];
    for (let d = start; d <= end; d = addDays(d, 7)) s.push(d);
    if (inSeason && !s.includes(today)) s.push(today);
    return s.sort();
  }, [start, end, today, inSeason]);
  const at = (list: { date: ISODate; share: number }[], d: ISODate) => list.find((p) => p.date === d)?.share ?? null;
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, 11 + i, 1)).toISOString().slice(0, 10));
  const every = W < 520 ? 2 : 1;
  const hasLast = pace.last.length > 0;
  // Last season's share on this day: between its weekly points, so ask the pace for it.
  const lastAt = (d: ISODate) => (d === today && inSeason ? pace.lastShare : at(pace.last, d));
  const lastToday = hasLast && inSeason ? pace.lastShare : null;

  return (
    <div ref={box} className="relative w-full" style={{ height: H }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const d = addDays(start, Math.round(((e.clientX - r.left - padL) / Math.max(1, W - padL - padR)) * span));
        setHover(stops.reduce((b, s) => (Math.abs(diffDays(s, d)) < Math.abs(diffDays(b, d)) ? s : b), stops[0]));
      }}
      onMouseLeave={() => setHover(null)}>
      {size.w > 0 && (
        <svg width={W} height={H} className="block overflow-visible" aria-hidden>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--c-line-strong)' : 'var(--c-line)'} strokeWidth={1} />
              <text x={padL - 6} y={y(t) + 3.5} textAnchor="end" className="num fill-[var(--c-ink-3)] text-micro">{t * 100}%</text>
            </g>
          ))}
          {months.map((m, i) => (i % every === 0 ? (
            <text key={m} x={x(addDays(m, 14))} y={H - 6} textAnchor="middle" className="fill-[var(--c-ink-3)] text-micro">{formatMonth(m).slice(0, 3)}</text>
          ) : null))}
          {inSeason && <line x1={x(today)} x2={x(today)} y1={padT} y2={y(0)} stroke="var(--c-line-strong)" strokeWidth={1} strokeDasharray="4 3" />}
          {hasLast && <path d={path(pace.last)} fill="none" stroke={LAST} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {nowArea && <path d={nowArea} fill={NOW} opacity={0.1} />}
          {nowLine && <path d={nowLine} fill="none" stroke={NOW} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {lastToday !== null && <circle cx={x(today)} cy={y(lastToday)} r={3.5} fill={LAST} stroke="var(--c-surface)" strokeWidth={2} />}
          {lastPt && <>
            <circle cx={x(lastPt.date)} cy={y(lastPt.share)} r={4.5} fill={NOW} stroke="var(--c-surface)" strokeWidth={2} />
            <text x={x(lastPt.date) + 8} y={y(lastPt.share) - 8} className="num fill-[var(--c-ink)] text-small font-semibold">{pct(lastPt.share)}</text>
          </>}
          {hover && <>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={y(0)} stroke="var(--c-ink-3)" strokeWidth={1} />
            {lastAt(hover) !== null && <circle cx={x(hover)} cy={y(lastAt(hover)!)} r={4} fill={LAST} stroke="var(--c-surface)" strokeWidth={2} />}
            {at(pace.now, hover) !== null && <circle cx={x(hover)} cy={y(at(pace.now, hover)!)} r={4} fill={NOW} stroke="var(--c-surface)" strokeWidth={2} />}
          </>}
        </svg>
      )}
      {hover && (
        <Tip x={x(hover)} y={0} width={W}>
          <p className="mb-1 font-medium text-ink">{hover === today ? 'Today' : `By ${dayMonth(hover)}`}</p>
          <TipRow color={NOW} label="This season" value={at(pace.now, hover) === null ? '—' : pct(at(pace.now, hover)!)} />
          {hasLast && <TipRow color={LAST} label="Last season" value={lastAt(hover) === null ? '—' : pct(lastAt(hover)!)} />}
        </Tip>
      )}
      <div className="sr-only"><table>
        <caption>Share of the season’s steps done by the first of each month, this season and last</caption>
        <thead><tr><th>Date</th><th>This season</th>{hasLast && <th>Last season</th>}</tr></thead>
        <tbody>{months.map((m) => {
          const d = stops.filter((s) => s <= m).at(-1) ?? start;
          return <tr key={m}><td>{dayMonth(m)}</td><td>{at(pace.now, d) === null ? '—' : pct(at(pace.now, d)!)}</td>{hasLast && <td>{lastAt(d) === null ? '—' : pct(lastAt(d)!)}</td>}</tr>;
        })}</tbody>
      </table></div>
    </div>
  );
}

/** "8 points ahead of last year", or null without a last season. */
export function paceLine(season: Season): { text: string; tone: 'ok' | 'warn' | 'neutral' } | null {
  const pace = seasonPace(season.year, season.today, season.rows, season.rows.flatMap((r) => (r.prev ? [r.prev] : [])));
  if (pace.lastShare === null || !pace.now.length) return null;
  const d = Math.round((pace.nowShare - pace.lastShare) * 100);
  if (Math.abs(d) < 2) return { text: 'Level with last year', tone: 'neutral' };
  return d > 0 ? { text: `${d} points ahead of last year`, tone: 'ok' } : { text: `${-d} points behind last year`, tone: 'warn' };
}

export function PacePanel({ season, height, className }: { season: Season; height?: number; className?: string }) {
  const line = useMemo(() => paceLine(season), [season]);
  const hasLast = season.rows.some((r) => r.prev);
  return (
    <Panel title="Pace" className={className}
      sub={<>Share of all steps done{hasLast ? ', against the same clients last season' : ''}{line && <>. <span className={cn('font-medium', line.tone === 'ok' ? 'text-ok' : line.tone === 'warn' ? 'text-warn' : 'text-ink-2')}>{line.text}</span></>}</>}
      actions={hasLast ? <Legend items={[{ label: 'This season', color: NOW }, { label: 'Last season', color: LAST }]} /> : undefined}>
      <PaceChart season={season} height={height} />
    </Panel>
  );
}

/** Each step: done now against done by this day last year. */
function VsLastYear({ season }: { season: Season }) {
  const data = useMemo(() => vsLastYear(season.rows, season.today), [season.rows, season.today]);
  const [hover, setHover] = useState<string | null>(null);
  const hasLast = data.some((d) => d.last);
  return (
    <Panel title="Against this day last year"
      sub={hasLast ? 'How far each step had come by the same date' : 'Shows once there is a season before this one'}
      actions={hasLast ? <Legend items={[{ label: 'This season', color: NOW }, { label: 'Last season, same day', color: LAST }]} /> : undefined}>
      <ul className="flex flex-col gap-2.5">
        {data.map((d) => {
          const now = d.now.total ? d.now.done / d.now.total : 0;
          const last = d.last && d.last.total ? d.last.done / d.last.total : null;
          const diff = last === null ? null : Math.round((now - last) * 100);
          return (
            <li key={d.key} tabIndex={0} className="relative grid grid-cols-[110px_minmax(0,1fr)_60px] items-center gap-3 rounded-lg outline-none focus-visible:bg-hover"
              onMouseEnter={() => setHover(d.key)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(d.key)} onBlur={() => setHover(null)}
              aria-label={`${MILESTONE[d.key].short}: ${d.now.done} of ${d.now.total} done${d.last ? `; last year by this day ${d.last.done} of ${d.last.total}` : ''}`}>
              <span className="truncate text-small text-ink-2" lang="nb">{MILESTONE[d.key].short}</span>
              <span className="flex flex-col gap-[3px]">
                <span className="h-1.5 overflow-hidden rounded-full bg-track"><span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${now * 100}%`, background: NOW }} /></span>
                {last !== null && <span className="h-1.5 overflow-hidden rounded-full bg-track"><span className="block h-full rounded-full" style={{ width: `${last * 100}%`, background: LAST }} /></span>}
              </span>
              <span className={cn('num text-right text-small', diff === null ? 'text-ink-3' : diff > 1 ? 'text-ok' : diff < -1 ? 'text-warn' : 'text-ink-3')}>
                {diff === null ? pct(now) : !d.now.done && !d.last!.done ? 'not yet' : diff === 0 ? '±0' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)} pts`}
              </span>
              {hover === d.key && (
                <div role="tooltip" className="pointer-events-none absolute top-full left-[110px] z-10 mt-1 w-[220px] rounded-lg bg-surface px-3 py-2 text-small shadow-pop">
                  <p className="mb-1 font-medium text-ink" lang="nb">{MILESTONE[d.key].label(ANY_PROFILE)}</p>
                  <TipRow color={NOW} label="This season" value={`${d.now.done} of ${d.now.total}`} />
                  {d.last && <TipRow color={LAST} label="Last season, same day" value={`${d.last.done} of ${d.last.total}`} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Last season: how many days before its date each step was done, on average. */
function Margins({ season }: { season: Season }) {
  const data = useMemo(() => {
    const m = averageMargin(season.rows.flatMap((r) => (r.prev ? [r.prev] : [])));
    return Object.entries(m).map(([key, days]) => ({ key: key as keyof typeof MILESTONE, days: days! }));
  }, [season.rows]);
  const max = Math.max(7, ...data.map((d) => Math.abs(d.days)));
  const late = data.filter((d) => d.days < 0).length;
  return (
    <Panel title="How early last season"
      sub={data.length ? `Average days before each step’s date${late ? `, ${late} step${late === 1 ? '' : 's'} late on average` : ', all ahead of time'}` : undefined}
      actions={data.length ? <Legend items={[{ label: 'Early', color: 'var(--c-ok)' }, { label: 'Late', color: 'var(--c-danger)' }]} /> : undefined}>
      {!data.length ? <QuietLine icon={Gauge}>Shows once a season before this one has steps done.</QuietLine> : (
        <ul className="flex flex-col gap-2.5" aria-label="Days early, by step">
          {data.map((d) => {
            const w = (Math.abs(d.days) / max) * 50;
            return (
              <li key={d.key} className="grid grid-cols-[110px_minmax(0,1fr)_92px] items-center gap-3" title={MILESTONE[d.key].label(ANY_PROFILE)}>
                <span className="truncate text-small text-ink-2" lang="nb">{MILESTONE[d.key].short}</span>
                <span className="relative h-2">
                  <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line-strong" />
                  <span className={cn('absolute inset-y-0 rounded-[4px]', d.days >= 0 ? 'left-1/2 bg-ok' : 'right-1/2 bg-danger')} style={{ width: `${w}%`, minWidth: d.days ? 3 : 0 }} />
                </span>
                <span className="num text-right text-small text-ink-2">{d.days === 0 ? 'on the day' : d.days > 0 ? `${d.days} d early` : `${-d.days} d late`}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** The season by company form: clients, how far, and the hours. */
function ByForm({ season }: { season: Season }) {
  const data = useMemo(() => byForm(season.rows), [season.rows]);
  const hours = data.reduce((s, f) => s + f.hours, 0);
  return (
    <Panel title="By company form" sub={`${season.rows.length} clients, about ${Math.round(hours)} hours. Hours are your estimates, or the usual for the form when none is set.`} flush>
      <table className="w-full text-small">
        <thead>
          <tr className="h-9 border-b border-line text-left text-caption text-ink-3">
            <th className="pl-[18px] font-medium">Form</th><th className="text-right font-medium">Clients</th>
            <th className="w-[44%] pl-6 font-medium">Steps done</th><th className="pr-[18px] text-right font-medium">Hours</th>
          </tr>
        </thead>
        <tbody>
          {data.map((f) => (
            <tr key={f.form} className="h-10 border-b border-line/70 last:border-0">
              <td className="pl-[18px]"><FormPill form={f.form} /></td>
              <td className="num text-right">{f.clients}</td>
              <td className="pl-6">
                <span className="flex items-center gap-3"><Bar value={f.done} total={f.total} tone="ok" className="flex-1" /><span className="num w-12 shrink-0 text-right text-ink-3">{f.done}/{f.total}</span></span>
              </td>
              <td className="num pr-[18px] text-right">{Math.round(f.hours)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export function InsightsView({ season }: { season: Season }) {
  return (
    <div className="flex flex-col gap-4">
      <PacePanel season={season} height={280} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
        <VsLastYear season={season} />
        <Margins season={season} />
      </div>
      <ByForm season={season} />
    </div>
  );
}
