// The wall screen: the season at a glance for a second monitor. Full screen, no sidebar, large type; it refreshes
// itself every few minutes and keeps the screen awake while it is shown. Read-only: click through to work.

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CircleCheckBig, Maximize, Minimize, RefreshCw } from 'lucide-react';
import { describeFocus, FOCUS_TONE } from '../components/yearEnd/Matrix';
import { dayMonth, daysText, ProgressRing, urgency } from '../components/yearEnd/bits';
import { useSeason } from '../components/yearEnd/useSeason';
import { useStore } from '../data/store';
import { diffDays } from '../lib/dates';
import { getLocale } from '../lib/format';
import { boardColumn, MILESTONES, seasonFor, type MilestoneKey } from '../lib/yearEnd';
import { Link, useRoute } from '../router';
import { cn } from '../ui/cn';

const REFRESH_MS = 5 * 60_000;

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
    <main className={cn('flex h-dvh flex-col gap-[1.2vw] overflow-hidden bg-canvas p-[1.6vw] text-ink', idle && 'cursor-none')}>
      <header className="flex items-center gap-4">
        <h1 className="text-[clamp(20px,1.9vw,40px)] font-semibold tracking-[-0.02em]">Årsoppgjør {year}</h1>
        <div className={cn('flex items-center gap-1.5 transition-opacity duration-500', idle ? 'pointer-events-none opacity-0' : 'opacity-100')}>
          <Link to={`/year-end${year !== seasonFor(today) ? `?year=${year}` : ''}`} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-2 hover:bg-hover hover:text-ink"><ArrowLeft className="size-4" /> Back</Link>
          <button onClick={toggleFull} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-2 hover:bg-hover hover:text-ink">
            {full ? <><Minimize className="size-4" /> Exit full screen</> : <><Maximize className="size-4" /> Full screen</>}
          </button>
          <button onClick={() => void reload().then(() => setUpdated(new Date()))} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-2 hover:bg-hover hover:text-ink"><RefreshCw className="size-4" /> Refresh</button>
        </div>
        <div className="ml-auto text-right">
          <p className="text-[clamp(20px,1.9vw,40px)] leading-none font-semibold">{time.format(now)}</p>
          <p className="mt-1 text-[clamp(11px,0.75vw,15px)] text-ink-3"><span className="capitalize">{date.format(now)}</span> · updated {time.format(updated)}</p>
        </div>
      </header>

      {!season.rows.length ? (
        <div className="flex flex-1 items-center justify-center text-[clamp(16px,1.4vw,28px)] text-ink-3">The {year} season hasn’t been set up yet.</div>
      ) : <>
        <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-[1.2vw]">
          <section className="flex items-center gap-[1.4vw] rounded-2xl border border-line bg-surface px-[1.6vw] py-[1.2vw]" aria-label="Season progress">
            <ProgressRing ratio={steps.total ? steps.done / steps.total : 0} size={150} stroke={13}>
              <span className="text-[34px] leading-none font-semibold">{steps.total ? Math.round((steps.done / steps.total) * 100) : 0}%</span>
              <span className="mt-1 text-[12px] text-ink-3">of the steps</span>
            </ProgressRing>
            <dl className="grid grid-cols-2 gap-x-[1.6vw] gap-y-[0.8vw]">
              <Stat label="Clients" value={season.rows.length} />
              <Stat label="Finished" value={finished} tone="ok" />
              <Stat label="Late" value={late} tone={late ? 'danger' : undefined} />
              <Stat label="Keep an eye on" value={watch} tone={watch ? 'warn' : undefined} />
            </dl>
          </section>
          <section className="grid grid-cols-2 gap-[1.2vw] xl:grid-cols-4" aria-label="Next deadlines">
            {countdowns.map((s) => {
              const days = diffDays(s.date, today);
              return (
                <div key={s.key} className={cn('flex flex-col justify-between rounded-2xl border px-[1.2vw] py-[1vw]', days < 0 ? 'border-danger/40 bg-danger-soft' : days <= 21 ? 'border-warn/40 bg-warn-soft' : 'border-line bg-surface')}>
                  <p className="text-[clamp(12px,0.85vw,17px)] font-medium text-ink-2" lang="nb">{s.def.short} · {dayMonth(s.date)}</p>
                  <p className={cn('my-1 text-[clamp(30px,3.2vw,64px)] leading-none font-semibold tracking-[-0.03em]', days < 0 ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink')}>
                    {days < 0 ? `${-days}` : days}<span className="ml-1.5 text-[0.4em] font-medium tracking-normal text-ink-3">{days < 0 ? 'days late' : days === 1 ? 'day' : 'days'}</span>
                  </p>
                  <div>
                    <p className="text-[clamp(11px,0.75vw,15px)] text-ink-3"><span className="font-semibold text-ink">{s.open.length}</span> of {s.total} left</p>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-ok" style={{ width: `${Math.round((s.done / s.total) * 100)}%` }} /></span>
                  </div>
                </div>
              );
            })}
            {!countdowns.length && <div className="col-span-full flex items-center justify-center rounded-2xl border border-line bg-surface text-ink-3"><CircleCheckBig className="mr-2 size-5 text-ok" /> Every deadline is met.</div>}
          </section>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] gap-[1.2vw]">
          <section className="flex min-h-0 flex-col rounded-2xl border border-line bg-surface p-[1.1vw]" aria-label="Needs you now">
            <h2 className="mb-2 text-[clamp(13px,0.95vw,19px)] font-semibold">Needs you now</h2>
            {focus.length ? (
              <ul className="flex min-h-0 flex-col gap-1.5 overflow-hidden">
                {focus.map((f, i) => {
                  const l = describeFocus(f, name);
                  const Icon = l.icon;
                  return (
                    <li key={`${f.kind}-${f.key ?? ''}-${f.clientIds.join()}-${i}`} className="flex items-center gap-3">
                      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', FOCUS_TONE[l.tone])}><Icon className="size-[18px]" /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-[clamp(13px,0.9vw,18px)] font-medium" lang="nb">{l.title}</span>
                        <span className="block truncate text-[clamp(11px,0.75vw,15px)] text-ink-3">{l.sub}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-ink-3">Nothing urgent.</p>}
          </section>
          <section className="flex min-h-0 flex-col rounded-2xl border border-line bg-surface p-[1.1vw]" aria-label="Where each client is">
            <h2 className="mb-2 text-[clamp(13px,0.95vw,19px)] font-semibold">Where each client is</h2>
            <div className="grid min-h-0 flex-1 gap-[0.8vw]" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))` }}>
              {columns.map((c) => (
                <div key={c.key} className="flex min-h-0 flex-col rounded-xl bg-sunken/70 p-[0.6vw]">
                  <p className="mb-1.5 flex items-baseline justify-between gap-1 text-[clamp(11px,0.8vw,16px)] font-semibold" lang="nb">
                    <span className="truncate">{c.label}</span><span className="text-ink-3">{c.rows.length}</span>
                  </p>
                  {/* A column with many clients flows into several, so a quiet board still uses the screen. */}
                  <ul className="min-h-0 flex-1 overflow-hidden" style={{ columnWidth: '12rem', columnGap: '0.5vw', columnFill: 'auto' }}>
                    {c.rows.slice(0, 60).map((r) => {
                      const u = r.next ? urgency(r.next) : 'later';
                      return (
                        <li key={r.client.id} className={cn('mb-1 break-inside-avoid truncate rounded-md px-1.5 py-0.5 text-[clamp(11px,0.75vw,15px)]', u === 'overdue' ? 'bg-danger-soft font-medium text-danger' : u === 'soon' ? 'bg-warn-soft text-warn' : 'bg-surface text-ink-2')}
                          title={r.next ? `${r.next.def.short} ${daysText(r.next.daysLeft)}` : 'All done'}>
                          {r.client.name}
                        </li>
                      );
                    })}
                    {c.rows.length > 60 && <li className="px-1.5 text-[clamp(11px,0.7vw,14px)] text-ink-3">+{c.rows.length - 60} more</li>}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      </>}
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'warn' | 'danger' }) {
  return (
    <div>
      <dt className="text-[clamp(11px,0.75vw,15px)] text-ink-3">{label}</dt>
      <dd className={cn('text-[clamp(22px,2vw,42px)] leading-tight font-semibold', tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : 'text-ink')}>{value}</dd>
    </div>
  );
}
