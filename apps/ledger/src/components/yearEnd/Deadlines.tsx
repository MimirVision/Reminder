// Every deadline and target of the season on one line from December to November: when, how many clients have done
// it, and who is left. Beside it, what is overdue now and the clients with their own dates.
import { useMemo, useState } from 'react';
import { AlarmClock, CalendarClock, CalendarX2, Check, CheckCircle2, ClipboardList, Flag, Target } from 'lucide-react';
import { diffDays } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { MILESTONE, type DeadlineSummary, type MilestoneKey } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { ANY_PROFILE, Bar, DateLeaf, dayMonth, daysText, Panel } from './bits';
import type { Season } from './useSeason';

type Show = 'all' | 'deadline' | 'target';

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
  const SHOW: { id: Show; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'deadline', label: 'Statutory deadlines' }, { id: 'target', label: 'Your targets' }];

  const today_ = (
    <li key="today" className="relative flex items-center gap-4 pb-5" aria-label={`Today, ${formatDate(today)}`}>
      <span className="flex w-14 shrink-0 justify-center"><span className="relative z-[1] rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-on-accent">Today</span></span>
      <span aria-hidden className="h-0 flex-1 border-t-2 border-dashed border-accent/50" />
      <span className="num text-[11.5px] text-accent-ink">{formatDate(today)}</span>
    </li>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 animate-rise-in xl:grid-cols-[minmax(0,1fr)_360px]">
      <section aria-label="Deadlines" className="rounded-2xl border border-line bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            <h3 className="text-[14px] font-semibold">Deadlines and targets</h3>
            <p className="mt-0.5 text-[12px] text-ink-3">{left ? `${left} statutory deadline${left === 1 ? '' : 's'} with clients left` : 'Every statutory deadline is done'} · in date order</p>
          </div>
          <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-1">
            {SHOW.map((f) => (
              <button key={f.id} role="radio" aria-checked={show === f.id} onClick={() => setShow(f.id)}
                className={cn('h-7 rounded-full px-2.5 text-[12px] font-medium transition-colors', show === f.id ? 'bg-ink text-canvas' : 'text-ink-2 hover:bg-hover')}>{f.label}</button>
            ))}
          </div>
        </header>
        <ol className="relative px-5 pt-5">
          <span aria-hidden className="absolute top-5 bottom-10 left-[47px] w-px bg-line" />
          {list.flatMap((s, i) => {
            const item = <Item key={s.key} s={s} season={season} clientName={clientName} onOpen={onOpen} onPick={onPick} />;
            return i === todayAt ? [today_, item] : [item];
          })}
          {todayAt < 0 && list.length > 0 && today_}
        </ol>
      </section>

      <div className="flex flex-col gap-4">
        <Panel title="Overdue now" icon={CalendarX2} sub={overdue.length ? `${overdue.length} step${overdue.length === 1 ? '' : 's'} past the date` : undefined}>
          {overdue.length ? (
            <ul className="-mx-2 flex max-h-[420px] flex-col overflow-auto">
              {overdue.map(({ row, view }) => (
                <li key={`${row.client.id}-${view.key}`}>
                  <button onClick={() => onOpen(row.client.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover/60">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger"><AlarmClock className="size-3.5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium">{row.client.name}</span>
                      <span className="block truncate text-[11.5px] text-ink-3"><span lang="nb">{view.def.short}</span> · {dayMonth(view.due.date)}</span>
                    </span>
                    <span className="num shrink-0 text-[11.5px] text-danger">{daysText(view.daysLeft)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="flex items-center gap-2.5 text-[12.5px] text-ink-2"><CheckCircle2 className="size-5 text-ok" /> Nothing is overdue.</p>}
        </Panel>
        <Panel title="Own dates" icon={CalendarClock} sub="Clients with a date of their own for a step: an extension, or a deadline of their own">
          {own.length ? (
            <ul className="-mx-2 flex flex-col">
              {own.map(({ row, view }) => (
                <li key={`${row.client.id}-${view.key}`}>
                  <button onClick={() => onOpen(row.client.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium">{row.client.name}</span>
                      <span className="block truncate text-[11.5px] text-ink-3"><span lang="nb">{view.def.short}</span>: {dayMonth(view.due.date)} instead of {dayMonth(view.due.original)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-[12.5px] text-ink-3">None. Set one from a step in the client list, for an extension or a client with its own deadline.</p>}
        </Panel>
      </div>
    </div>
  );
}

function Item({ s, season, clientName, onOpen, onPick }: {
  s: DeadlineSummary; season: Season; clientName: (id: string) => string; onOpen: (id: string) => void; onPick: (key: MilestoneKey) => void;
}) {
  const { today } = season;
  const days = diffDays(s.date, today);
  const allDone = s.done === s.total;
  const tone = allDone ? 'ok' : s.overdue ? 'danger' : days <= 21 && days >= 0 ? 'warn' : days < 0 ? 'neutral' : 'accent';
  const [more, setMore] = useState(false);
  const open = more ? s.open : s.open.slice(0, 10);
  const Kind = s.def.kind === 'deadline' ? Flag : Target;
  return (
    <li className="relative flex gap-3 pb-5 sm:gap-4">
      <span className="relative z-[1]"><DateLeaf date={s.date} tone={tone} big /></span>
      <article aria-label={MILESTONE[s.key].label(ANY_PROFILE)} className={cn('min-w-0 flex-1 rounded-xl border p-3.5 transition-colors sm:p-4', allDone ? 'border-line bg-sunken/40' : s.overdue ? 'border-danger/35' : 'border-line hover:border-line-strong')}>
        <div className="flex flex-wrap-reverse items-start gap-x-3 gap-y-1">
          <div className="min-w-[min(100%,260px)] flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold [overflow-wrap:anywhere]" lang="nb">{MILESTONE[s.key].label(ANY_PROFILE)}</span>
              <span className={cn('inline-flex h-5 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold', s.def.kind === 'deadline' ? 'bg-accent-soft text-accent-ink' : 'bg-sunken text-ink-2')}>
                <Kind className="size-3" /> {s.def.kind === 'deadline' ? 'Deadline' : 'Your target'}
              </span>
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{s.def.hint(ANY_PROFILE)}</p>
          </div>
          <span className={cn('num shrink-0 text-[13px] font-semibold', allDone ? 'text-ok' : s.overdue ? 'text-danger' : days <= 21 ? 'text-warn' : 'text-ink-2')}>
            {allDone ? <span className="inline-flex items-center gap-1"><Check className="size-4" /> Done</span> : daysText(days).replace(/^in /, 'In ')}
          </span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Bar done={s.done} total={s.total} className="flex-1" tone={s.overdue ? 'warn' : 'ok'} />
          <span className="num shrink-0 text-[12px] text-ink-2"><span className="font-semibold text-ink">{s.done}</span> of {s.total} done{s.overdue ? <span className="text-danger"> · {s.overdue} overdue</span> : null}</span>
        </div>
        {s.moved && <p className="num mt-2 text-[11.5px] text-ink-3">Moved from a weekend or public holiday to {formatDate(s.date)}.</p>}
        {s.open.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-[11.5px] font-medium text-ink-3">Left</p>
            <ul className="flex flex-wrap gap-1.5">
              {open.map((o) => (
                <li key={o.clientId}>
                  <button onClick={() => onOpen(o.clientId)} className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors hover:border-line-strong hover:text-accent',
                    o.due < today ? 'border-danger/30 bg-danger-soft/50' : 'border-line bg-surface')}>
                    <span className="max-w-[180px] truncate">{clientName(o.clientId)}</span>
                    {o.due !== s.date && <span className="num text-[11px] text-ink-3">{dayMonth(o.due)}</span>}
                  </button>
                </li>
              ))}
              {s.open.length > 10 && <li><button onClick={() => setMore(!more)} className="h-7 rounded-full px-2.5 text-[12px] font-medium text-accent hover:bg-hover">{more ? 'Fewer' : `+${s.open.length - 10} more`}</button></li>}
            </ul>
          </div>
        )}
        {!allDone && (
          <button onClick={() => onPick(s.key)} className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-accent hover:underline">
            <ClipboardList className="size-3.5" /> Show in the client list
          </button>
        )}
      </article>
    </li>
  );
}
