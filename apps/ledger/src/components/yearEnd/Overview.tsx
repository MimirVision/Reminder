// The season's overview: how far it has come and the deadlines counting down, the season as a road, what needs you
// now, the clients ready to start, what the coming two weeks hold, each step across the clients, and the pace against last year. The other tabs
// get a slim strip with the same numbers instead of the whole header.
import { useMemo, useState } from 'react';
import { AlarmClock, CalendarClock, CheckCircle2, ListChecks } from 'lucide-react';
import { diffDays } from '../../lib/dates';
import { stepProgress, weekAhead } from '../../lib/yearEndStats';
import { MILESTONE, type MilestoneKey } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Legend, TipRow } from '../home/charts';
import { ANY_PROFILE, Bar, DateLeaf, dayMonth, daysText, Panel, pct, ProgressRing, RiskDot } from './bits';
import { Hero, Road, seasonTotals } from './Hero';
import { PacePanel, paceLine } from './Insights';
import { ReadyQueue } from './Queue';
import { FocusList } from './Matrix';
import { StrayNotice } from './Stray';
import type { Season } from './useSeason';

/** The season in one line, above the tabs that aren't the overview. */
export function Pulse({ season }: { season: Season }) {
  const t = seasonTotals(season);
  const line = useMemo(() => paceLine(season), [season]);
  const next = t.upcoming[0];
  const days = next ? diffDays(next.open[0].due, season.today) : 0;
  return (
    <div role="group" aria-label="The season so far" className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-2.5 animate-fade-in">
      <h2 className="sr-only">The season so far</h2>
      <span className="flex items-center gap-3">
        <ProgressRing ratio={t.ratio} size={40} stroke={4.5}><span className="num text-[10.5px] font-semibold">{pct(t.ratio)}</span></ProgressRing>
        <span className="flex flex-col">
          <span className="text-[13px]"><span className="num font-semibold">{t.steps.done}</span> <span className="text-ink-2">of</span> <span className="num">{t.steps.total}</span> <span className="text-ink-2">steps done</span></span>
          <span className="num text-[11.5px] text-ink-3">{t.finished} of {season.rows.length} clients finished</span>
        </span>
      </span>
      <span aria-hidden className="hidden h-8 w-px bg-line sm:block" />
      <span className="flex items-center gap-3 text-[12.5px] text-ink-2">
        <span className="inline-flex items-center gap-1.5"><RiskDot level="late" /><span className="num font-medium text-ink">{t.risk.late}</span> late</span>
        <span className="inline-flex items-center gap-1.5"><RiskDot level="watch" /><span className="num font-medium text-ink">{t.risk.watch}</span> to watch</span>
      </span>
      {next && <>
        <span aria-hidden className="hidden h-8 w-px bg-line sm:block" />
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <AlarmClock className={cn('size-4', days < 0 ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink-3')} />
          Next deadline: <span className="font-medium text-ink" lang="nb">{next.def.short}</span>
          <span className={cn('num', days < 0 ? 'text-danger' : 'text-ink-3')}>{daysText(days)}</span>
          <span className="num text-ink-3">· {next.total - next.done} left</span>
        </span>
      </>}
      {line && <span className={cn('ml-auto text-[12px] font-medium', line.tone === 'ok' ? 'text-ok' : line.tone === 'warn' ? 'text-warn' : 'text-ink-3')}>{line.text}</span>}
    </div>
  );
}

/** This week's planned closings, and the steps that fall due in the next two weeks. */
function ComingUp({ season, clientName, onOpen }: { season: Season; clientName: (id: string) => string; onOpen: (id: string) => void }) {
  const { rows, today, settings } = season;
  const ahead = useMemo(() => weekAhead(rows.map((r) => ({ clientId: r.client.id, data: r.data, views: r.views })), today), [rows, today]);
  const hours = Math.round(ahead.planned.reduce((s, p) => s + p.hours, 0) * 10) / 10;
  // By date, then by step: "Aksjonær · Nordvik, Bergsli".
  const days = useMemo(() => {
    const out: { date: string; days: number; steps: { key: MilestoneKey; ids: string[] }[] }[] = [];
    for (const d of ahead.due) {
      let day = out.find((x) => x.date === d.date);
      if (!day) { day = { date: d.date, days: d.days, steps: [] }; out.push(day); }
      const step = day.steps.find((s) => s.key === d.key);
      if (step) step.ids.push(d.clientId); else day.steps.push({ key: d.key, ids: [d.clientId] });
    }
    return out;
  }, [ahead.due]);
  const [all, setAll] = useState(false);
  const shown = all ? days : days.slice(0, 5);

  return (
    <Panel title="Coming up" icon={CalendarClock} sub="This week’s closings, and what falls due in the next 14 days">
      {ahead.planned.length > 0 && (
        <div className="mb-4 rounded-xl bg-sunken/60 p-3">
          <p className="flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className="font-medium">Closing this week</span>
            <span className={cn('num text-[12px]', hours > settings.capacity ? 'text-warn' : 'text-ink-3')}>{hours} of {settings.capacity} h</span>
          </p>
          <Bar done={Math.min(hours, settings.capacity)} total={settings.capacity} tone={hours > settings.capacity ? 'warn' : 'accent'} className="mt-2" />
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {ahead.planned.map((p) => (
              <li key={p.clientId}>
                <button onClick={() => onOpen(p.clientId)} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[12px] hover:border-line-strong hover:text-accent">
                  <span className="max-w-[160px] truncate">{clientName(p.clientId)}</span><span className="num text-ink-3">{p.hours} h</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {shown.length ? (
        <ol className="flex flex-col gap-3">
          {shown.map((d) => (
            <li key={d.date} className="flex gap-3">
              <DateLeaf date={d.date} tone={d.days <= 3 ? 'warn' : 'accent'} />
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="num text-[11.5px] text-ink-3">{d.days === 0 ? 'Today' : d.days === 1 ? 'Tomorrow' : `In ${d.days} days`}</p>
                <ul className="mt-0.5 flex flex-col gap-1">
                  {d.steps.map((s) => (
                    <li key={s.key} className="text-[12.5px] leading-snug">
                      <span className="font-medium" lang="nb">{MILESTONE[s.key].short}</span>
                      <span className="text-ink-3"> · </span>
                      {s.ids.slice(0, 4).map((id, i) => (
                        <span key={id}>{i > 0 && <span className="text-ink-3">, </span>}<button onClick={() => onOpen(id)} className="text-ink-2 hover:text-accent hover:underline">{clientName(id)}</button></span>
                      ))}
                      {s.ids.length > 4 && <span className="text-ink-3"> and {s.ids.length - 4} more</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
          {days.length > 5 && <li><button onClick={() => setAll(!all)} className="w-full rounded-lg py-1.5 text-[12px] font-medium text-ink-3 hover:bg-hover hover:text-ink">{all ? 'Show fewer' : `Show all ${days.length} days`}</button></li>}
        </ol>
      ) : (
        <p className="flex items-center gap-2.5 text-[12.5px] text-ink-2"><CheckCircle2 className="size-5 text-ok" /> Nothing falls due in the next two weeks.</p>
      )}
    </Panel>
  );
}

const SEG = { done: 'var(--c-ok)', doing: 'var(--c-info)', overdue: 'var(--c-danger)', todo: 'var(--c-line-strong)' };

/** Each step across the clients it applies to: done, in progress, overdue and to do, as one stacked bar. */
function StepBars({ season, onPick }: { season: Season; onPick: (key: MilestoneKey) => void }) {
  const steps = useMemo(() => stepProgress(season.rows), [season.rows]);
  const [hover, setHover] = useState<MilestoneKey | null>(null);
  return (
    <Panel title="Step by step" icon={ListChecks} sub="Each step across the clients it applies to. Pick one to see who has it left."
      actions={<Legend items={[{ label: 'Done', color: SEG.done }, { label: 'In progress', color: SEG.doing }, { label: 'Overdue', color: SEG.overdue }, { label: 'To do', color: SEG.todo }]} />}>
      <ul className="-mx-2 flex flex-col">
        {steps.map((s) => {
          const sum = season.summary.find((x) => x.key === s.key);
          const segs = (['done', 'doing', 'overdue', 'todo'] as const).filter((k) => s[k] > 0);
          return (
            <li key={s.key} className="relative">
              <button onClick={() => onPick(s.key)} onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(s.key)} onBlur={() => setHover(null)}
                aria-label={`${MILESTONE[s.key].short}: ${s.done} of ${s.total} done, ${s.doing} in progress, ${s.overdue} overdue, ${s.todo} to do. Show who has it left`}
                className="grid w-full grid-cols-[minmax(84px,128px)_minmax(0,1fr)_52px] items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hover/60">
                <span className="min-w-0">
                  <span className="block truncate text-[12.5px] font-medium" lang="nb">{MILESTONE[s.key].short}</span>
                  {sum && <span className="num block text-[11px] text-ink-3">{MILESTONE[s.key].kind === 'deadline' ? 'Deadline' : 'Target'} {dayMonth(sum.date)}</span>}
                </span>
                <span className="flex h-3 gap-[2px] overflow-hidden rounded-[4px]">
                  {segs.map((k) => <span key={k} className="block h-full transition-[flex-grow] duration-500" style={{ flexGrow: s[k], flexBasis: 0, minWidth: 3, background: SEG[k] }} />)}
                </span>
                <span className="num text-right text-[12px] text-ink-3"><span className={cn('font-semibold', s.done === s.total ? 'text-ok' : 'text-ink')}>{s.done}</span>/{s.total}</span>
              </button>
              {hover === s.key && (
                <div role="tooltip" className="pointer-events-none absolute top-full left-[136px] z-10 -mt-0.5 w-[220px] rounded-lg bg-surface px-3 py-2 text-[12px] shadow-pop">
                  <p className="mb-1 font-medium text-ink" lang="nb">{MILESTONE[s.key].label(ANY_PROFILE)}</p>
                  <TipRow color={SEG.done} label="Done" value={s.done} />
                  <TipRow color={SEG.doing} label="In progress" value={s.doing} />
                  <TipRow color={SEG.overdue} label="Overdue" value={s.overdue} />
                  <TipRow color={SEG.todo} label="To do" value={s.todo} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function Overview({ season, clientName, onPick, onOpen, onRequest, onPlan }: {
  season: Season; clientName: (id: string) => string; onPick: (key: MilestoneKey) => void; onOpen: (id: string) => void; onRequest: (ids: string[]) => void; onPlan: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 animate-rise-in">
      <Hero season={season} onPick={onPick} />
      <Road season={season} onPick={onPick} clientName={clientName} />
      <StrayNotice season={season} />
      {/* Two columns from xl: what to act on (left), what is coming and how fast (right). */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <FocusList season={season} clientName={clientName} onOpen={onOpen} onRequest={onRequest} onPlan={onPlan} />
          <ReadyQueue season={season} onOpen={onOpen} />
          <StepBars season={season} onPick={onPick} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <ComingUp season={season} clientName={clientName} onOpen={onOpen} />
          <PacePanel season={season} />
        </div>
      </div>
    </div>
  );
}
