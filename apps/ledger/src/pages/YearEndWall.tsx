// The wall screen: the season at a glance for a second monitor. Full screen, no sidebar, large type; it refreshes
// itself every few minutes and keeps the screen awake while it is shown. Read-only: click through to work.

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, CircleCheckBig, Maximize, Minimize, RefreshCw } from 'lucide-react';
import { describeFocus, FOCUS_TONE } from '../components/yearEnd/Matrix';
import { dayMonth, daysText, urgency } from '../components/yearEnd/bits';
import { useSeason } from '../components/yearEnd/useSeason';
import { useStore } from '../data/store';
import { diffDays } from '../lib/dates';
import { getLocale } from '../lib/format';
import { boardColumn, MILESTONES, seasonFor, type MilestoneKey } from '../lib/yearEnd';
import { Link, useRoute } from '../router';
import { buttonCls } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Bar, Ring } from '../ui/meter';

const REFRESH_MS = 5 * 60_000;
/** The wall's two sizes of running text: they grow with the screen. */
const LINE = 'text-[clamp(13px,0.92vw,19px)]', SMALL = 'text-[clamp(12px,0.78vw,16px)]';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 15_000); return () => window.clearInterval(t); }, []);
  return now;
}

/** Keeps the screen on while the wall is visible, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    type Lock = { release(): Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<Lock> } };
    if (!nav.wakeLock) return;
    let lock: Lock | null = null;
    const take = () => { if (document.visibilityState === 'visible') nav.wakeLock!.request('screen').then((l) => { lock = l; }, () => {}); };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => {}); };
  }, []);
}

/** Controls show while the mouse moves and fade after a few seconds, so the wall stays clean. */
function useIdle(ms = 3500) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t = window.setTimeout(() => setIdle(true), ms);
    const wake = () => { setIdle(false); window.clearTimeout(t); t = window.setTimeout(() => setIdle(true), ms); };
    window.addEventListener('pointermove', wake);
    window.addEventListener('keydown', wake);
    return () => { window.clearTimeout(t); window.removeEventListener('pointermove', wake); window.removeEventListener('keydown', wake); };
  }, [ms]);
  return idle;
}

export function YearEndWall() {
  const { today, reload, clientById, snap } = useStore();
  const { query } = useRoute();
  const asked = Number(query.get('year'));
  const year = Number.isInteger(asked) && asked > 2000 ? asked : seasonFor(today);
  const season = useSeason(year);
  const now = useClock();
  const idle = useIdle();
  const [updated, setUpdated] = useState(() => new Date());
  const [full, setFull] = useState(() => !!document.fullscreenElement);
  useWakeLock();

  useEffect(() => {
    const t = window.setInterval(() => { void reload().then(() => setUpdated(new Date())); }, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [reload]);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => { const prev = document.title; document.title = `Årsoppgjør ${year} · Wall`; return () => { document.title = prev; }; }, [year]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const steps = season.rows.reduce((s, r) => ({ done: s.done + r.progress.done, total: s.total + r.progress.total }), { done: 0, total: 0 });
  const share = steps.total ? Math.round((steps.done / steps.total) * 100) : 0;
  const finished = season.rows.filter((r) => !r.next).length;
  const late = season.rows.filter((r) => r.risk.level === 'late').length;
  const watch = season.rows.filter((r) => r.risk.level === 'watch').length;
  const countdowns = season.summary.filter((s) => s.def.kind === 'deadline' && s.open.length).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  const name = (id: string) => clientById.get(id)?.name ?? 'A client';
  const focus = season.focus.slice(0, 7);
  const columns = useMemo(() => {
    const m = new Map<MilestoneKey | 'done', typeof season.rows>();
    for (const r of season.rows) { const c = boardColumn(r.views); m.set(c, [...(m.get(c) ?? []), r]); }
    return [...MILESTONES.filter((d) => m.has(d.key)).map((d) => ({ key: d.key as MilestoneKey | 'done', label: d.short })), ...(m.has('done') ? [{ key: 'done' as const, label: 'Ferdig' }] : [])]
      .map((c) => ({ ...c, rows: (m.get(c.key) ?? []).sort((a, b) => (a.next?.daysLeft ?? 9999) - (b.next?.daysLeft ?? 9999)) }));
  }, [season.rows]);
  // The clock follows the workspace's date format and time zone, on a 24-hour clock like the rest of Ledger.
  const zone = snap.workspace.timezone || undefined;
  const time = new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone });
  const date = new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone });

  return (
    <main className={cn('flex flex-col gap-4 bg-canvas p-4 text-ink lg:h-dvh lg:gap-[1vw] lg:overflow-hidden lg:p-[1.6vw]', idle && 'cursor-none')}>
      <header className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <h1 className="text-[clamp(20px,1.9vw,40px)] leading-none font-semibold tracking-[-0.025em]">Årsoppgjør {year}</h1>
        <div className={cn('flex items-center gap-1 transition-opacity duration-500 max-lg:order-last max-lg:-ml-3 max-lg:w-full', idle ? 'pointer-events-none opacity-0' : 'opacity-100')}>
          <Link to={`/year-end${year !== seasonFor(today) ? `?year=${year}` : ''}`} className={buttonCls('ghost')}><ArrowLeft /> Back</Link>
          <button onClick={toggleFull} className={buttonCls('ghost')}>
            {full ? <><Minimize /> Exit full screen</> : <><Maximize /> Full screen</>}
          </button>
          <button onClick={() => void reload().then(() => setUpdated(new Date()))} className={buttonCls('ghost')}><RefreshCw /> Refresh</button>
        </div>
        <div className="ml-auto flex items-end gap-4 text-right lg:gap-[1.2vw]">
          <p className={cn(SMALL, 'text-ink-3')}><span className="block text-ink-2">{date.format(now).replace(/^./, (c) => c.toUpperCase())}</span>Updated {time.format(updated)}</p>
          <p className="num text-[clamp(24px,2.5vw,52px)] leading-[0.85] font-semibold tracking-[-0.03em]">{time.format(now)}</p>
        </div>
      </header>

      {!season.rows.length ? (
        <div className="flex flex-1 items-center justify-center text-[clamp(16px,1.4vw,28px)] text-ink-3">The {year} season hasn’t been set up yet.</div>
      ) : <>
        <Card className="grid shrink-0 grid-cols-1 xl:grid-cols-[auto_minmax(0,1fr)]">
          <section className="flex items-center gap-5 border-line p-5 max-xl:border-b lg:gap-[1.8vw] lg:px-[1.6vw] lg:py-[1.3vw] xl:border-r" aria-label="Season progress">
            <Ring value={steps.done} total={steps.total} size={148} stroke={13} label={`${share}% of the steps done`}>
              <span className="num text-hero leading-none font-semibold tracking-[-0.03em]">{share}%</span>
              <span className="mt-1 text-small text-ink-3">of the steps</span>
            </Ring>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 lg:gap-x-[2vw] lg:gap-y-[0.8vw]">
              <Stat label="Clients" value={season.rows.length} />
              <Stat label="Finished" value={finished} tone={finished ? 'ok' : undefined} />
              <Stat label="Late" value={late} tone={late ? 'danger' : undefined} />
              <Stat label="Keep an eye on" value={watch} tone={watch ? 'warn' : undefined} />
            </dl>
          </section>
          <section className="grid min-w-0 grid-cols-2 gap-px bg-line lg:grid-cols-4" aria-label="Next deadlines">
            {countdowns.map((s) => {
              const days = diffDays(s.date, today);
              return (
                <div key={s.key} className="flex min-w-0 flex-col justify-between bg-surface p-5 lg:px-[1.4vw] lg:py-[1.3vw]">
                  <div>
                    <p className={cn('truncate font-medium', LINE)} lang="nb">{s.def.short}</p>
                    <p className={cn('num text-ink-3', SMALL)}>{dayMonth(s.date)}</p>
                  </div>
                  <p className={cn('num my-2 lg:my-[0.6vw] text-[clamp(30px,3.6vw,72px)] leading-none font-semibold tracking-[-0.035em]', days < 0 ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink')}>
                    {Math.abs(days)}<span className="ml-1.5 text-[max(0.34em,13px)] font-medium tracking-normal text-ink-3">{days < 0 ? 'days late' : days === 1 ? 'day' : 'days'}</span>
                  </p>
                  <div>
                    <Bar value={s.done} total={s.total} tone={s.overdue ? 'danger' : 'ok'} />
                    <p className={cn('num mt-1.5 text-ink-3', SMALL)}><span className="font-semibold text-ink">{s.open.length}</span> of {s.total} left</p>
                  </div>
                </div>
              );
            })}
            {countdowns.length > 0 && Array.from({ length: 4 - countdowns.length }, (_, i) => <div key={i} className={cn('bg-surface', i >= countdowns.length % 2 && 'max-lg:hidden')} aria-hidden />)}
            {!countdowns.length && <p className={cn('col-span-full flex items-center justify-center gap-2 bg-surface text-ink-2', LINE)}><CircleCheckBig className="size-5 text-ok" aria-hidden /> Every deadline is met.</p>}
          </section>
        </Card>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-[1vw]">
          <Card as="section" className="flex min-h-0 flex-col" aria-label="Needs you now">
            <h2 className={cn('border-b border-line px-5 py-3 font-semibold lg:px-[1.3vw] lg:py-[0.8vw]', LINE)}>Needs you now</h2>
            {focus.length ? (
              <ul className="flex min-h-0 flex-col divide-y divide-line/70 overflow-hidden">
                {focus.map((f, i) => {
                  const l = describeFocus(f, name);
                  const Icon = l.icon;
                  return (
                    <li key={`${f.kind}-${f.key ?? ''}-${f.clientIds.join()}-${i}`} className="flex items-center gap-3 px-5 py-2.5 lg:gap-[0.9vw] lg:px-[1.3vw] lg:py-[0.65vw]">
                      <Icon className={cn('size-[clamp(16px,1.15vw,24px)] shrink-0', FOCUS_TONE[l.tone])} strokeWidth={1.9} aria-hidden />
                      <span className="min-w-0">
                        <span className={cn('block truncate font-medium', LINE)} lang="nb">{l.title}</span>
                        <span className={cn('block truncate', SMALL, l.tone === 'danger' ? 'text-danger' : 'text-ink-3')}>{l.sub}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className={cn('px-5 py-4 text-ink-3 lg:px-[1.3vw] lg:py-[1vw]', LINE)}>Nothing urgent.</p>}
          </Card>
          <Card as="section" className="flex min-h-0 flex-col" aria-label="Where each client is">
            <h2 className={cn('border-b border-line px-5 py-3 font-semibold lg:px-[1.3vw] lg:py-[0.8vw]', LINE)}>Where each client is</h2>
            {/* A step takes as much width as it has clients (in columns that fit the screen's height), so one busy step
                doesn't run off the bottom beside empty ones. */}
            <div className="flex min-h-0 flex-1 gap-3 p-3 max-lg:flex-col lg:gap-[0.7vw] lg:p-[0.9vw]">
              {columns.map((c) => (
                <div key={c.key} className="flex min-h-0 min-w-0 flex-col rounded-xl bg-well px-2 pb-2 lg:flex-(--grow) lg:px-[0.6vw] lg:pb-[0.6vw]" style={{ '--grow': `${Math.max(1, Math.ceil(c.rows.length / 10))} 1 0` } as CSSProperties}>
                  <p className={cn('flex items-baseline gap-2 px-1 py-2.5 font-semibold lg:py-[0.6vw]', LINE)} lang="nb">
                    <span className="truncate">{c.label}</span><span className={cn('num font-normal text-ink-3', SMALL)}>{c.rows.length}</span>
                  </p>
                  {/* A column with many clients flows into several, so a quiet board still uses the screen. */}
                  <ul className="min-h-0 flex-1 overflow-hidden max-lg:![column-fill:balance]" style={{ columnWidth: 'max(11rem, 12vw)', columnGap: '0.5vw', columnFill: 'auto' }}>
                    {c.rows.slice(0, 60).map((r) => {
                      const u = r.next ? urgency(r.next) : 'later';
                      return (
                        <li key={r.client.id} className={cn('mb-1.5 flex break-inside-avoid items-baseline gap-2 rounded-md border border-line bg-surface px-2.5 py-1 lg:mb-[0.35vw] lg:px-[0.6vw] lg:py-[0.35vw]', SMALL)}
                          title={r.next ? `${r.next.def.short} ${daysText(r.next.daysLeft)}` : 'All done'}>
                          <span className="min-w-0 flex-1 truncate font-medium">{r.client.name}</span>
                          {r.next && u !== 'later' && <span className={cn('num shrink-0', u === 'overdue' ? 'text-danger' : 'text-warn')}>{r.next.daysLeft < 0 ? `${-r.next.daysLeft}d late` : `${r.next.daysLeft}d`}</span>}
                        </li>
                      );
                    })}
                    {c.rows.length > 60 && <li className={cn('px-1.5 text-ink-3', SMALL)}>+{c.rows.length - 60} more</li>}
                  </ul>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </>}
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'warn' | 'danger' }) {
  return (
    <div>
      <dt className={cn('text-ink-3', SMALL)}>{label}</dt>
      <dd className={cn('num text-[clamp(22px,2vw,42px)] leading-tight font-semibold tracking-[-0.02em]', tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : 'text-ink')}>{value}</dd>
    </div>
  );
}
