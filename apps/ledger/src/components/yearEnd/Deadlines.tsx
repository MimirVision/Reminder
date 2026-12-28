// Every deadline and target of the season in date order: when, how many clients have done it, and who is left. Beside it,
// when there are any, what is overdue now and the clients with their own dates.
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { diffDays } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { MILESTONE, type DeadlineSummary, type MilestoneKey } from '../../lib/yearEnd';
import { ClientAvatar } from '../../ui/avatar';
import { cn } from '../../ui/cn';
import { Chips } from '../../ui/field';
import { Bar } from '../../ui/meter';
import { ANY_PROFILE, DateLeaf, dayMonth, daysText, Panel } from './bits';
import { ClientChip } from './Overview';
import type { Season } from './useSeason';

type Show = 'all' | 'deadline' | 'target';
/** How many of the clients left are named before "+12 more". */
const FIRST = 5;

export function DeadlinesView({ season, clientName, onOpen, onPick }: {
  season: Season; clientName: (id: string) => string; onOpen: (id: string) => void; onPick: (key: MilestoneKey) => void;
}) {
  const { summary, today, rows } = season;
  const [show, setShow] = useState<Show>('all');
  const list = useMemo(() => [...summary].sort((a, b) => a.date.localeCompare(b.date)).filter((s) => show === 'all' || s.def.kind === show), [summary, show]);
  const todayAt = list.findIndex((s) => s.date >= today);
  const overdue = useMemo(() => rows.flatMap((r) => r.views.filter((v) => v.overdue).map((v) => ({ row: r, view: v })))
    .sort((a, b) => a.view.daysLeft - b.view.daysLeft), [rows]);
  const own = useMemo(() => rows.flatMap((r) => r.views.filter((v) => v.due.overridden).map((v) => ({ row: r, view: v }))), [rows]);
  const left = summary.filter((s) => s.def.kind === 'deadline' && s.done < s.total).length;
  const aside = overdue.length > 0 || own.length > 0;

  // A line across the list where today falls, once some of it is behind.
  const now = (
    <li key="today" className="flex items-center gap-3 px-[18px] py-1.5" aria-label={`Today, ${formatDate(today)}`}>
      <span className="rounded-full bg-accent px-2 py-px text-micro font-medium text-on-accent">Today</span>
      <span aria-hidden className="h-px flex-1 bg-accent/40" />
      <span className="num text-caption text-accent-ink">{formatDate(today)}</span>
    </li>
  );

  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-4 animate-rise-in', aside && 'xl:grid-cols-[minmax(0,1fr)_340px]')}>
      <Panel title="Deadlines and targets" label="Deadlines" flush
        sub={left ? `${left} statutory deadline${left === 1 ? '' : 's'} with clients left, in date order` : 'Every statutory deadline is done'}
        actions={<Chips label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All' }, { value: 'deadline', label: 'Statutory deadlines' }, { value: 'target', label: 'Your targets' }]} />}>
        <ol className="divide-y divide-line/70">
          {list.flatMap((s, i) => {
            const item = <Item key={s.key} s={s} season={season} clientName={clientName} onOpen={onOpen} onPick={onPick} />;
            return i === todayAt && i > 0 ? [now, item] : [item];
          })}
          {todayAt < 0 && list.length > 0 && now}
        </ol>
        {!own.length && <p className="border-t border-line px-[18px] py-3 text-small text-ink-3">A client with an extension, or a deadline of its own? Open its step in the client list and give it another date.</p>}
      </Panel>

      {aside && (
        <div className="flex flex-col gap-4 xl:sticky xl:top-[68px]">
          {overdue.length > 0 && (
            <Panel title="Overdue now" count={overdue.length} flush>
              <ul className="max-h-[420px] divide-y divide-line/70 overflow-auto">
                {overdue.map(({ row, view }) => (
                  <li key={`${row.client.id}-${view.key}`}>
                    <Row id={row.client.id} name={row.client.name} onOpen={onOpen} line={<><span lang="nb">{view.def.short}</span>, {dayMonth(view.due.date)}</>}
                      end={<span className="num shrink-0 text-small font-medium text-danger">{daysText(view.daysLeft)}</span>} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {own.length > 0 && (
            <Panel title="Own dates" count={own.length} flush sub="An extension, or a deadline of their own">
              <ul className="divide-y divide-line/70">
                {own.map(({ row, view }) => (
                  <li key={`${row.client.id}-${view.key}`}>
                    <Row id={row.client.id} name={row.client.name} onOpen={onOpen} line={<><span lang="nb">{view.def.short}</span>: {dayMonth(view.due.date)} instead of {dayMonth(view.due.original)}</>} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ id, name, line, end, onOpen }: { id: string; name: string; line: React.ReactNode; end?: React.ReactNode; onOpen: (id: string) => void }) {
  return (
    <button onClick={() => onOpen(id)} className="flex w-full items-center gap-3 px-[18px] py-2 text-left transition-colors hover:bg-hover/60 focus-visible:-outline-offset-2">
      <ClientAvatar id={id} name={name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium">{name}</span>
        <span className="num block truncate text-small text-ink-3">{line}</span>
      </span>
      {end}
    </button>
  );
}

function Item({ s, season, clientName, onOpen, onPick }: {
  s: DeadlineSummary; season: Season; clientName: (id: string) => string; onOpen: (id: string) => void; onPick: (key: MilestoneKey) => void;
}) {
  const { today } = season;
  const days = diffDays(s.date, today);
  const allDone = s.done === s.total;
  const tone = allDone ? 'ok' : s.overdue ? 'danger' : days <= 21 && days >= 0 ? 'warn' : s.def.kind === 'deadline' && days >= 0 ? 'accent' : 'neutral';
  const [more, setMore] = useState(false);
  // One more name is no longer than "+1 more".
  const first = s.open.length <= FIRST + 1 ? s.open.length : FIRST;
  const open = more ? s.open : s.open.slice(0, first);
  return (
    <li>
      <article aria-label={MILESTONE[s.key].label(ANY_PROFILE)} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-3 px-[18px] py-4 sm:grid-cols-[auto_minmax(0,1fr)_184px] sm:gap-x-5">
        <div className="sm:row-span-2"><DateLeaf date={s.date} tone={tone} big /></div>
        <div className="min-w-0 sm:pr-5">
          <h3 className={cn('text-title font-semibold text-balance [overflow-wrap:anywhere]', allDone && 'text-ink-2')} lang="nb">{MILESTONE[s.key].label(ANY_PROFILE)}</h3>
          <p className="mt-0.5 max-w-[72ch] text-small text-pretty text-ink-3">
            <span className={cn('font-medium', s.def.kind === 'deadline' ? 'text-ink-2' : 'text-ink-3')}>{s.def.kind === 'deadline' ? 'Statutory deadline.' : 'Your target.'}</span>{' '}
            {s.def.hint(ANY_PROFILE)}{s.moved && ' Moved from a weekend or public holiday.'}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1 sm:pt-0.5">
          <p className="flex items-baseline justify-between gap-3 text-small">
            <span className={cn('num font-medium', allDone ? 'inline-flex items-center gap-1 text-ok' : s.overdue ? 'text-danger' : days <= 21 && days >= 0 ? 'text-warn' : 'text-ink')}>
              {allDone ? <><Check className="size-3.5" strokeWidth={2.5} /> Done</> : daysText(days).replace(/^./, (c) => c.toUpperCase())}
            </span>
            <span className="num text-ink-3">{s.done} of {s.total}</span>
          </p>
          <Bar value={s.done} total={s.total} tone={s.overdue ? 'danger' : 'ok'} label={`${s.done} of ${s.total} done`} className="mt-1.5" />
          {s.overdue > 0 && <p className="num mt-1.5 text-caption text-danger">{s.overdue} past the date</p>}
        </div>
        {s.open.length > 0 && (
          <div className="col-span-2 flex flex-wrap items-start gap-x-4 gap-y-2 sm:col-start-2">
            <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" aria-label="Clients left">
              {open.map((o) => <li key={o.clientId} className="max-w-full"><ClientChip name={clientName(o.clientId)} detail={o.due !== s.date ? dayMonth(o.due) : undefined} late={o.due < today} onClick={() => onOpen(o.clientId)} /></li>)}
              {s.open.length > first && <li><button onClick={() => setMore(!more)} aria-expanded={more} className="h-7 rounded-md px-2 text-small font-medium text-ink-3 hover:bg-hover hover:text-ink">{more ? 'Show fewer' : `+${s.open.length - first} more`}</button></li>}
            </ul>
            <button onClick={() => onPick(s.key)} className="h-7 shrink-0 rounded-md text-small font-medium text-accent hover:underline max-sm:w-full max-sm:text-left">Show in the client list</button>
          </div>
        )}
      </article>
    </li>
  );
}
