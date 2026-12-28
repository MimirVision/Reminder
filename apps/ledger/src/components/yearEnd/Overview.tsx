// The season's overview: how far it has come and the deadlines counting down, the season as a road, what needs you
// now, the clients ready to start, what the coming two weeks hold, each step across the clients, and the pace against
// last year.
import { useMemo, useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { stepProgress, weekAhead } from '../../lib/yearEndStats';
import { MILESTONE, type MilestoneKey } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Bar } from '../../ui/meter';
import { QuietLine } from '../../ui/states';
import { Legend, TipRow } from '../home/charts';
import { ANY_PROFILE, DateLeaf, dayMonth, MoreRow, Panel } from './bits';
import { Hero, Road } from './Hero';
import { PacePanel } from './Insights';
import { ReadyQueue } from './Queue';
import { FocusList } from './Matrix';
import { StrayNotice } from './Stray';
import type { Season } from './useSeason';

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
    <Panel title="Coming up" sub="The closings planned for this week, and what falls due in the next 14 days" flush>
      {ahead.planned.length > 0 && (
        <div className="border-b border-line px-[18px] py-3.5">
          <p className="flex items-baseline justify-between gap-2 text-small">
            <span className="font-medium text-ink">Closing this week</span>
            <span className={cn('num', hours > settings.capacity ? 'text-warn' : 'text-ink-3')}>{hours} of {settings.capacity} h</span>
          </p>
          <Bar value={Math.min(hours, settings.capacity)} total={settings.capacity} tone={hours > settings.capacity ? 'warn' : 'accent'} className="mt-2" />
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {ahead.planned.map((p) => <li key={p.clientId}><ClientChip name={clientName(p.clientId)} detail={`${p.hours} h`} onClick={() => onOpen(p.clientId)} /></li>)}
          </ul>
        </div>
      )}
      {shown.length ? (
        <ol className="divide-y divide-line/70">
          {shown.map((d) => (
            <li key={d.date} className="flex gap-3.5 px-[18px] py-3">
              <DateLeaf date={d.date} tone={d.days <= 3 ? 'warn' : 'accent'} />
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="num text-caption text-ink-3">{d.days === 0 ? 'Today' : d.days === 1 ? 'Tomorrow' : `In ${d.days} days`}</p>
                <ul className="mt-0.5 flex flex-col gap-1">
                  {d.steps.map((s) => (
                    <li key={s.key} className="text-small leading-snug">
                      <span className="mr-1.5 font-medium" lang="nb">{MILESTONE[s.key].short}</span>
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
          {days.length > 5 && <li><MoreRow open={all} onToggle={() => setAll(!all)}>Show all {days.length} days</MoreRow></li>}
        </ol>
      ) : <QuietLine icon={CalendarCheck} good>Nothing falls due in the next two weeks.</QuietLine>}
    </Panel>
  );
}

/** A client as a small pill that opens its year-end, with one more word (its hours, a date) when there is one. */
export function ClientChip({ name, detail, late, onClick }: { name: string; detail?: string; late?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn('inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2.5 text-small transition-colors hover:border-line-strong hover:text-accent', late ? 'border-danger/25 bg-danger-soft/60' : 'border-line bg-surface')}>
      <span className="max-w-[180px] truncate">{name}</span>{detail && <span className="num text-caption text-ink-3">{detail}</span>}
    </button>
  );
}

const SEG = { done: 'var(--c-ok)', doing: 'var(--c-info)', overdue: 'var(--c-danger)', todo: 'var(--c-line-strong)' };

/** Each step across the clients it applies to: done, in progress, overdue and to do, as one stacked bar. */
function StepBars({ season, onPick }: { season: Season; onPick: (key: MilestoneKey) => void }) {
  const steps = useMemo(() => stepProgress(season.rows), [season.rows]);
  const [hover, setHover] = useState<MilestoneKey | null>(null);
  return (
    <Panel title="Step by step" sub="Each step across the clients it applies to. Pick one to see who has it left." flush
      actions={<Legend items={[{ label: 'Done', color: SEG.done }, { label: 'In progress', color: SEG.doing }, { label: 'Overdue', color: SEG.overdue }, { label: 'To do', color: SEG.todo }]} />}>
      <ul className="flex flex-col py-2">
        {steps.map((s) => {
          const sum = season.summary.find((x) => x.key === s.key);
          const segs = (['done', 'doing', 'overdue', 'todo'] as const).filter((k) => s[k] > 0);
          return (
            <li key={s.key} className="relative">
              <button onClick={() => onPick(s.key)} onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(s.key)} onBlur={() => setHover(null)}
                aria-label={`${MILESTONE[s.key].short}: ${s.done} of ${s.total} done, ${s.doing} in progress, ${s.overdue} overdue, ${s.todo} to do. Show who has it left`}
                className="grid w-full grid-cols-[minmax(84px,128px)_minmax(0,1fr)_44px] items-center gap-3 px-[18px] py-1.5 text-left transition-colors hover:bg-hover/60 focus-visible:-outline-offset-2">
                <span className="min-w-0">
                  <span className="block truncate text-small font-medium" lang="nb">{MILESTONE[s.key].short}</span>
                  {sum && <span className="num block text-caption text-ink-3">{MILESTONE[s.key].kind === 'deadline' ? 'Deadline' : 'Target'} {dayMonth(sum.date)}</span>}
                </span>
                <span className="flex h-2 gap-[2px] overflow-hidden rounded-full">
                  {segs.map((k) => <span key={k} className="block h-full transition-[flex-grow] duration-500" style={{ flexGrow: s[k], flexBasis: 0, minWidth: 3, background: SEG[k] }} />)}
                </span>
                <span className="num text-right text-small text-ink-3"><span className={cn('font-semibold', s.done === s.total ? 'text-ok' : 'text-ink')}>{s.done}</span>/{s.total}</span>
              </button>
              {hover === s.key && (
                <div role="tooltip" className="pointer-events-none absolute top-full left-[146px] z-10 -mt-0.5 w-[220px] rounded-lg bg-surface px-3 py-2 text-small shadow-pop">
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

export function Overview({ season, clientName, onPick, onOpen, onRequest, onPlan, onRisk }: {
  season: Season; clientName: (id: string) => string; onPick: (key: MilestoneKey) => void; onOpen: (id: string) => void; onRequest: (ids: string[]) => void; onPlan: () => void;
  /** Shows the clients who are late or need watching. */
  onRisk: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 animate-rise-in">
      <Hero season={season} onPick={onPick} onRisk={onRisk} />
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
