// Two charts for the season. Risk: each client a dot, by days to its next step (across) and the work left (up), so
// the clients that need you now gather top left. Capacity: the hours planned each week against what the week holds,
// with the deadlines marked. Plain SVG and HTML; every mark has a hover/focus tooltip, and each chart a table for
// screen readers. Colours: status tokens where the colour means on track / watch / late, --viz-1 for planned hours.

import { useMemo, useState } from 'react';
import { Flag } from 'lucide-react';
import { useStore } from '../../data/store';
import { addDays, isoWeek, maxDate, startOfWeek, type ISODate } from '../../lib/dates';
import { holidayName } from '../../lib/holidays';
import { niceMax } from '../../lib/insights';
import { defaultHours, hoursLeft, weekCapacity, weekLoad, weeksBetween, type RiskLevel } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Popover } from '../../ui/overlay';
import { Legend, Swatch, Tip, TipRow, useSize } from '../home/charts';
import { dayMonth, daysText, RISK_LABEL } from './bits';
import type { Season, SeasonRow } from './useSeason';

const RISK_COLOR: Record<RiskLevel, string> = { ok: 'var(--c-ok)', watch: 'var(--c-warn)', late: 'var(--c-danger)' };

function Card({ title, sub, legend, children }: { title: string; sub: string; legend?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-3.5">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold">{title}</h3>
          <p className="mt-0.5 text-[12px] text-ink-3">{sub}</p>
        </div>
        {legend}
      </header>
      <div className="px-5 pt-4 pb-4">{children}</div>
    </section>
  );
}

// ── Risk ─────────────────────────────────────────────────────────────────────────

/** Clients on the same spot (same days, same hours) share one dot, with their count. */
interface Cluster { key: string; x: number; y: number; rows: SeasonRow[]; level: RiskLevel }
const WORST: RiskLevel[] = ['late', 'watch', 'ok'];

export function RiskChart({ season, onOpen }: { season: Season; onOpen: (r: SeasonRow) => void }) {
  const [box, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const live = useMemo(() => season.rows.filter((r) => r.next), [season.rows]);
  const points = useMemo(() => {
    const m = new Map<string, Cluster>();
    for (const r of live) {
      const x = r.next!.daysLeft, y = hoursLeft(r.data, r.views), key = `${x}|${y}`;
      const c = m.get(key) ?? { key, x, y, rows: [], level: 'ok' as RiskLevel };
      c.rows.push(r);
      c.level = WORST.find((l) => c.rows.some((q) => q.risk.level === l))!;
      m.set(key, c);
    }
    return [...m.values()];
  }, [live]);
  const finished = season.rows.length - live.length;

  const H = 312, padL = 40, padR = 16, padT = 26, padB = 34;
  const W = Math.max(280, size.w);
  const xs = points.map((p) => p.x);
  const xStep = Math.max(7, niceMax(Math.max(...xs.map(Math.abs), 28)).step);
  const xMin = Math.min(-xStep, Math.floor(Math.min(0, ...xs) / xStep) * xStep);
  const xMax = Math.max(28, Math.ceil(Math.max(0, ...xs) / xStep) * xStep);
  const { max: yMax, step: yStep } = niceMax(Math.max(4, ...points.map((p) => p.y)));
  const sx = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
  const sy = (y: number) => padT + (1 - y / yMax) * (H - padT - padB);
  const xTicks = Array.from({ length: Math.floor((xMax - xMin) / xStep) + 1 }, (_, i) => xMin + i * xStep);
  const yTicks = Array.from({ length: Math.floor(yMax / yStep) + 1 }, (_, i) => i * yStep);
  // "Act now": due within two weeks with at least a third of the most work left.
  const zone = { x1: sx(14), y1: sy(yMax / 3) };
  const score = (p: Cluster) => (p.y + 1) / Math.max(1, p.x + 15);
  const labelled = new Set([...points].sort((a, b) => score(b) - score(a)).slice(0, 4).filter((p) => p.x <= 21).map((p) => p.key));
  const hp = points.find((p) => p.key === hover);
  const counts = WORST.map((l) => ({ l, n: live.filter((r) => r.risk.level === l).length }));
  const nameOf = (p: Cluster) => (p.rows.length > 1 ? `${p.rows.length} clients` : p.rows[0].client.name.length > 22 ? `${p.rows[0].client.name.slice(0, 21)}…` : p.rows[0].client.name);

  return (
    <Card title="Risk" sub={`Days to each client’s next step against the work left${finished ? ` · ${finished} finished, not shown` : ''}`}
      legend={<Legend items={counts.filter((c) => c.n).map((c) => ({ label: `${RISK_LABEL[c.l]} (${c.n})`, color: RISK_COLOR[c.l] }))} />}>
      <div ref={box} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        {size.w > 0 && (
          <svg width={W} height={H} className="block overflow-visible" role="group" aria-label="Risk chart: clients by days to their next step and hours of work left">
            <rect x={padL} y={padT} width={Math.max(0, zone.x1 - padL)} height={Math.max(0, zone.y1 - padT)} fill="var(--c-danger-soft)" rx={6} />
            <text x={padL + 8} y={padT + 16} className="fill-[var(--c-danger)] text-[11px] font-medium">Act now</text>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? 'var(--c-line-strong)' : 'var(--c-line)'} strokeWidth={1} />
                <text x={padL - 6} y={sy(t) + 3.5} textAnchor="end" className="num fill-[var(--c-ink-3)] text-[10.5px]">{t}</text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={sx(t)} y={H - padB + 15} textAnchor="middle" className="num fill-[var(--c-ink-3)] text-[10.5px]">{t === 0 ? 'Today' : t}</text>
            ))}
            <line x1={sx(0)} x2={sx(0)} y1={padT} y2={H - padB} stroke="var(--c-ink-3)" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={W - padR} y={H - 4} textAnchor="end" className="fill-[var(--c-ink-3)] text-[10.5px]">Days to the next step →</text>
            <text x={4} y={11} className="fill-[var(--c-ink-3)] text-[10.5px]">Hours left ↑</text>
            {points.map((p) => {
              const cx = sx(p.x), cy = sy(p.y), on = hover === p.key, n = p.rows.length, r = n > 1 ? 7 : 5;
              const label = n > 1
                ? `${n} clients, ${daysText(p.x)} and about ${p.y} hours left each: ${p.rows.map((q) => q.client.name).join(', ')}. Press to choose one.`
                : `${p.rows[0].client.name}: ${RISK_LABEL[p.level]}. Next: ${p.rows[0].next!.def.short}, ${daysText(p.x)}. About ${p.y} hours left.`;
              const mark = (
                <g key={p.key} role="button" tabIndex={0} className="cursor-pointer outline-none" aria-label={label}
                  onMouseEnter={() => setHover(p.key)} onFocus={() => setHover(p.key)} onBlur={() => setHover(null)}
                  onClick={() => (n > 1 ? setPicking(p.key) : onOpen(p.rows[0]))}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (n > 1) setPicking(p.key); else onOpen(p.rows[0]); } }}>
                  <circle cx={cx} cy={cy} r={14} fill="transparent" />
                  <circle cx={cx} cy={cy} r={on ? r + 1.5 : r} fill={RISK_COLOR[p.level]} stroke="var(--c-surface)" strokeWidth={2} />
                  {n > 1 && <text x={cx} y={cy + 3.5} textAnchor="middle" className="pointer-events-none fill-white text-[9.5px] font-semibold">{n}</text>}
                  {on && <circle cx={cx} cy={cy} r={r + 5} fill="none" stroke="var(--c-ink-3)" strokeWidth={1} />}
                  {labelled.has(p.key) && !on && <text x={cx + r + 5} y={cy + 3.5} className="pointer-events-none fill-[var(--c-ink-2)] text-[11px]">{nameOf(p)}</text>}
                </g>
              );
              return n > 1 ? (
                <Popover key={p.key} open={picking === p.key} onOpenChange={(o) => setPicking(o ? p.key : null)} trigger={mark}>
                  <ul className="max-h-72 w-64 overflow-auto p-1.5" aria-label="Clients on this spot">
                    {p.rows.map((q) => (
                      <li key={q.client.id}>
                        <button onClick={() => { setPicking(null); onOpen(q); }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-hover">
                          <Swatch color={RISK_COLOR[q.risk.level]} round /><span className="min-w-0 flex-1 truncate">{q.client.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Popover>
              ) : mark;
            })}
          </svg>
        )}
        {hp && !picking && (
          <Tip x={sx(hp.x)} y={Math.max(0, sy(hp.y) - (hp.rows.length > 1 ? 96 + Math.min(6, hp.rows.length) * 18 : 112))} width={W}>
            {hp.rows.length > 1 ? <>
              <p className="mb-1 font-medium text-ink">{hp.rows.length} clients</p>
              {hp.rows.slice(0, 6).map((q) => <TipRow key={q.client.id} color={RISK_COLOR[q.risk.level]} label={q.client.name} value="" />)}
              {hp.rows.length > 6 && <p className="text-[11px] text-ink-3">+{hp.rows.length - 6} more</p>}
              <div className="mt-1 border-t border-line pt-1">
                <TipRow label="Due" value={daysText(hp.x)} />
                <TipRow label="Hours left each (est.)" value={hp.y} />
              </div>
              <p className="mt-1 text-[11px] text-ink-3">Click to choose one</p>
            </> : <>
              <p className="mb-1 truncate font-medium text-ink">{hp.rows[0].client.name}</p>
              <TipRow color={RISK_COLOR[hp.level]} label="Risk" value={RISK_LABEL[hp.level]} />
              <TipRow label={`Next: ${hp.rows[0].next!.def.short}`} value={dayMonth(hp.rows[0].next!.due.date)} />
              <TipRow label="Due" value={daysText(hp.x)} />
              <TipRow label="Hours left (est.)" value={hp.y} />
              <p className="mt-1 text-[11px] text-ink-3">Click to open</p>
            </>}
          </Tip>
        )}
        <div className="sr-only"><table>
          <caption>Clients by days to their next step and estimated hours left</caption>
          <thead><tr><th>Client</th><th>Risk</th><th>Next step</th><th>Days</th><th>Hours left</th></tr></thead>
          <tbody>{live.map((r) => <tr key={r.client.id}><td>{r.client.name}</td><td>{RISK_LABEL[r.risk.level]}</td><td>{r.next!.def.short}</td><td>{r.next!.daysLeft}</td><td>{hoursLeft(r.data, r.views)}</td></tr>)}</tbody>
        </table></div>
      </div>
      {!points.length && <p className="text-[12.5px] text-ink-3">Every client has finished. Nothing to chart.</p>}
    </Card>
  );
}

// ── Capacity ─────────────────────────────────────────────────────────────────────

const padL0 = 34;

export function CapacityChart({ season, onPlan }: { season: Season; onPlan?: () => void }) {
  const { calendar, clientById } = useStore();
  const { rows, settings, year, today, summary } = season;
  const cal = calendar === 'none' ? 'NO' : calendar;
  const [box, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const first = rows.reduce((m, r) => (r.data.plannedWeek && r.data.plannedWeek < m ? r.data.plannedWeek : m), startOfWeek(`${year + 1}-01-01`));
  const last = rows.reduce((m, r) => (r.data.plannedWeek ? maxDate(m, addDays(r.data.plannedWeek, 7 * (r.data.planWeeks - 1))) : m), `${year + 1}-06-30`);
  const weeks = useMemo(() => weeksBetween(first, addDays(last, 7)), [first, last]);
  const load = useMemo(() => weekLoad(rows.map((r) => ({ week: r.data.plannedWeek, weeks: r.data.planWeeks, hours: r.data.estHours ?? defaultHours(r.data.profile) }))), [rows]);
  const who = useMemo(() => {
    const m = new Map<ISODate, string[]>();
    for (const r of rows) {
      if (!r.data.plannedWeek) continue;
      for (let k = 0; k < r.data.planWeeks; k++) { const w = addDays(r.data.plannedWeek, 7 * k); m.set(w, [...(m.get(w) ?? []), r.client.id]); }
    }
    return m;
  }, [rows]);
  const data = weeks.map((w) => ({ w, h: Math.round((load.get(w) ?? 0) * 10) / 10, cap: Math.round(weekCapacity(w, settings.capacity, cal) * 10) / 10, holiday: Array.from({ length: 5 }, (_, i) => holidayName(addDays(w, i), cal)).find(Boolean) ?? null }));
  // The deadlines, gathered by week: "Lønn · Aksjonær" on 31 January.
  const flags = useMemo(() => {
    const m = new Map<ISODate, { names: string[]; date: ISODate }>();
    for (const s of summary) {
      if (s.def.kind !== 'deadline' && s.key !== 'closing') continue;
      const w = startOfWeek(s.date);
      const f = m.get(w) ?? { names: [], date: s.date };
      f.names.push(s.def.short);
      m.set(w, f);
    }
    return m;
  }, [summary]);

  const W = Math.max(280, size.w);
  const band = (W - padL0 - 8) / data.length;
  // Each deadline's label goes on the first line where it doesn't run into another one.
  const flagRows = useMemo(() => {
    const ends: number[] = [];
    const out = new Map<ISODate, number>();
    data.forEach((d, i) => {
      const f = flags.get(d.w);
      if (!f) return;
      const x = padL0 + band * (i + 0.5), w = 14 + f.names.join(' · ').length * 6.2;
      const left = x + w > W ? x - w : x;
      let row = ends.findIndex((e) => e < left - 6);
      if (row < 0) { row = ends.length; ends.push(0); }
      ends[row] = left + w;
      out.set(d.w, row);
    });
    return { rows: Math.max(1, ends.length), at: out };
  }, [data, flags, band, W]);
  const padL = padL0, padR = 8, padB = 26, padT = 14 + flagRows.rows * 15;
  const H = 260 + padT;
  const { max, step } = niceMax(Math.max(settings.capacity, ...data.map((d) => d.h)));
  const barW = Math.max(4, Math.min(24, band - 6));
  const sy = (h: number) => padT + (1 - h / max) * (H - padT - padB);
  const bx = (i: number) => padL + band * i + (band - barW) / 2;
  const over = data.filter((d) => d.h > d.cap + 0.05);
  const planned = data.reduce((s, d) => s + d.h, 0);
  const unplanned = rows.filter((r) => !r.data.plannedWeek && r.views.some((v) => v.key === 'closing' && (v.state === 'todo' || v.state === 'doing'))).length;
  const labelEvery = band < 26 ? 4 : band < 40 ? 2 : 1;
  const thisWeek = startOfWeek(today);
  const hd = hover !== null ? data[hover] : null;

  return (
    <Card title="Capacity" sub={`${Math.round(planned)} h planned · ${over.length ? `${over.length} week${over.length === 1 ? '' : 's'} over capacity` : 'no week over capacity'}${unplanned ? ` · ${unplanned} not planned yet` : ''}`}
      legend={(
        <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-ink-2" aria-label="Legend">
          <li className="inline-flex items-center gap-1.5"><Swatch color="var(--viz-1)" />Planned hours</li>
          <li className="inline-flex items-center gap-1.5"><Swatch color="var(--c-danger)" />Over capacity</li>
          <li className="inline-flex items-center gap-1.5"><svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke="var(--c-ink-3)" strokeWidth="1.5" strokeDasharray="4 3" /></svg>Capacity</li>
          <li className="inline-flex items-center gap-1.5"><Flag className="size-3 text-ink-3" />Deadline</li>
        </ul>
      )}>
      <div ref={box} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        {size.w > 0 && (
          <svg width={W} height={H} className="block" role="img" aria-label="Planned hours per week against capacity">
            {Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? 'var(--c-line-strong)' : 'var(--c-line)'} strokeWidth={1} />
                <text x={padL - 6} y={sy(t) + 3.5} textAnchor="end" className="num fill-[var(--c-ink-3)] text-[10.5px]">{t}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = padL + band * i;
              const flag = flags.get(d.w);
              return (
                <g key={d.w}>
                  {d.w === thisWeek && <rect x={x} y={padT} width={band} height={H - padT - padB} fill="var(--c-accent-soft)" opacity={0.6} />}
                  {flag && (() => {
                    const row = flagRows.at.get(d.w) ?? 0, cx = x + band / 2, ty = 12 + row * 15;
                    const w = 14 + flag.names.join(' · ').length * 6.2, flip = cx + w > W;
                    return <>
                      <line x1={cx} x2={cx} y1={ty + 3} y2={H - padB} stroke="var(--c-line-strong)" strokeWidth={1} />
                      <text x={flip ? cx - 3 : cx + 3} y={ty} textAnchor={flip ? 'end' : 'start'} className="fill-[var(--c-ink-2)] text-[10.5px] font-medium" lang="nb">⚑ {flag.names.join(' · ')}</text>
                    </>;
                  })()}
                </g>
              );
            })}
            {data.map((d, i) => {
              const within = Math.min(d.h, d.cap), extra = Math.max(0, d.h - d.cap);
              const yIn = sy(within), yTop = sy(d.h);
              return (
                <g key={d.w} className={cn(hover === i && 'opacity-80')}>
                  {within > 0 && <path d={roundTop(bx(i), yIn, barW, sy(0) - yIn, extra > 0.05 ? 0 : 4)} fill="var(--viz-1)" />}
                  {extra > 0.05 && <path d={roundTop(bx(i), yTop, barW, Math.max(2, yIn - yTop - 2), 4)} fill="var(--c-danger)" />}
                </g>
              );
            })}
            {/* Capacity: a dashed step line, lower in weeks with public holidays. */}
            <path d={data.map((d, i) => `${i ? 'L' : 'M'}${padL + band * i},${sy(d.cap)} L${padL + band * (i + 1)},${sy(d.cap)}`).join(' ')} fill="none" stroke="var(--c-ink-3)" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={W - padR} y={sy(data[data.length - 1]?.cap ?? settings.capacity) - 5} textAnchor="end" className="fill-[var(--c-ink-2)] text-[10.5px]">Capacity {settings.capacity} h</text>
            {data.map((d, i) => (i % labelEvery === 0 ? (
              <text key={d.w} x={padL + band * (i + 0.5)} y={H - 8} textAnchor="middle" className={cn('num text-[10.5px]', d.holiday ? 'fill-[var(--c-warn)]' : 'fill-[var(--c-ink-3)]')}>W{isoWeek(d.w).week}</text>
            ) : null))}
            {/* Hit targets: the whole week band, taller than any bar. */}
            {data.map((d, i) => (
              <rect key={d.w} x={padL + band * i} y={padT} width={band} height={H - padT - padB} fill="transparent" tabIndex={0} role="img" className="outline-none focus-visible:fill-[var(--c-hover)]"
                aria-label={`Week ${isoWeek(d.w).week}: ${d.h} hours planned of ${d.cap}${d.holiday ? ` (${d.holiday})` : ''}`}
                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
            ))}
          </svg>
        )}
        {hd && (
          <Tip x={padL + band * (hover! + 0.5)} y={Math.max(0, sy(hd.h) - 140)} width={W}>
            <p className="mb-1 font-medium text-ink">Week {isoWeek(hd.w).week} · {dayMonth(hd.w)}–{dayMonth(addDays(hd.w, 4))}</p>
            <TipRow color="var(--viz-1)" label="Planned" value={`${hd.h} h`} />
            <TipRow label="Capacity" value={`${hd.cap} h`} />
            {hd.h > hd.cap + 0.05 && <TipRow color="var(--c-danger)" label="Over by" value={`${Math.round((hd.h - hd.cap) * 10) / 10} h`} />}
            {hd.holiday && <p className="mt-0.5 text-[11px] text-warn">{hd.holiday}</p>}
            {flags.get(hd.w) && <p className="mt-0.5 text-[11px] text-ink-2" lang="nb">⚑ {flags.get(hd.w)!.names.join(', ')} · {dayMonth(flags.get(hd.w)!.date)}</p>}
            {(who.get(hd.w) ?? []).length > 0 && (
              <p className="mt-1 border-t border-line pt-1 text-[11px] text-ink-3">{(who.get(hd.w) ?? []).slice(0, 5).map((id) => clientById.get(id)?.name).join(', ')}{(who.get(hd.w) ?? []).length > 5 ? ` +${(who.get(hd.w) ?? []).length - 5}` : ''}</p>
            )}
          </Tip>
        )}
        <div className="sr-only"><table>
          <caption>Planned hours per week against capacity</caption>
          <thead><tr><th>Week</th><th>Planned hours</th><th>Capacity</th><th>Deadlines</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.w}><td>Week {isoWeek(d.w).week}</td><td>{d.h}</td><td>{d.cap}</td><td>{flags.get(d.w)?.names.join(', ') ?? ''}</td></tr>)}</tbody>
        </table></div>
      </div>
      {unplanned > 0 && onPlan && <p className="mt-2 text-[12px] text-ink-3">{unplanned} client{unplanned === 1 ? ' has' : 's have'} no week yet. <button onClick={onPlan} className="font-medium text-accent hover:underline">Plan them</button></p>}
    </Card>
  );
}

/** A column with its top corners rounded and a square base. */
function roundTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

