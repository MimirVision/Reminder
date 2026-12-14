// The weekly review: on a Friday afternoon, look back at the week (what got done, what slipped), move what slipped to
// next week, see who you are waiting for, and look ahead. Everything is computed by lib/review.ts.
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Clock, Hourglass } from 'lucide-react';
import { Page } from '../components/Shell';
import { useUI } from '../components/ui-state';
import { useStore } from '../data/store';
import { addDays, isISODate, isoWeek, startOfWeek, type ISODate } from '../lib/dates';
import { formatDayShort, formatWeekdayShort } from '../lib/format';
import { holidayName } from '../lib/holidays';
import { formatDuration } from '../lib/meetings';
import { doneOn, isReviewTime, nextWeek, nextWorkingMonday, waitedDays, weekReview, type ReviewDay } from '../lib/review';
import type { Occurrence } from '../lib/types';
import { Link, useRoute } from '../router';
import { DueDate } from '../ui/badges';
import { Button, IconButton } from '../ui/button';
import { cn } from '../ui/cn';
import { useToast } from '../ui/toast';

const range = (start: ISODate, end: ISODate) => {
  const [a, b] = [formatDayShort(start), formatDayShort(end)];
  return `${a.replace(/^\S+\s/, '')} – ${b.replace(/^\S+\s/, '')}`;
};

export function Review() {
  const { snap, today, calendar, run, patchOccurrence, saveSettings, clientById } = useStore();
  const { query, navigate } = useRoute();
  const ui = useUI();
  const toast = useToast();
  const thisWeek = startOfWeek(today);
  const asked = query.get('week');
  const week = asked && isISODate(asked) && startOfWeek(asked) <= thisWeek ? startOfWeek(asked) : thisWeek;
  const r = useMemo(() => weekReview(snap.occurrences, snap.meetings, week, calendar), [snap.occurrences, snap.meetings, week, calendar]);
  const next = useMemo(() => nextWeek(snap.occurrences, snap.meetings, week, calendar), [snap.occurrences, snap.meetings, week, calendar]);
  const monday = nextWorkingMonday(week, calendar);
  const target = monday > today ? monday : nextWorkingMonday(today, calendar);
  const current = week === thisWeek;
  const reviewed = snap.workspace.settings.reviewedWeek === week;
  const go = (w: ISODate) => navigate(w === thisWeek ? '/review' : `/review?week=${w}`);
  const name = (t: Occurrence) => clientById.get(t.clientId)?.name ?? '';

  const moveAll = async (tasks: Occurrence[]) => {
    const before = tasks.map((t) => ({ id: t.id, dueDate: t.dueDate }));
    const n = await run(async (repo) => { for (const t of tasks) await repo.updateOccurrence(t.id, { dueDate: target }); return tasks.length; });
    if (n) {
      toast.show(`${n} task${n === 1 ? '' : 's'} moved to ${formatDayShort(target)}`, {
        undo: () => void run(async (repo) => { for (const b of before) await repo.updateOccurrence(b.id, { dueDate: b.dueDate }); return true; }),
      });
    }
  };
  const finish = () => void saveSettings({ reviewedWeek: week }).then((ok) => ok && toast.show(`Week ${r.week} reviewed. Have a good weekend.`));

  const counted = r.onTime + r.late;
  return (
    <Page title="Weekly review" docTitle={`Weekly review · week ${r.week}`}
      subtitle={<>Week {r.week} · {range(r.start, r.end)}{reviewed && <span className="ml-2 inline-flex items-center gap-1 text-ok"><CheckCircle2 className="size-3.5" /> Reviewed</span>}</>}
      actions={(
        <div className="flex items-center gap-1">
          <IconButton label="Previous week" onClick={() => go(addDays(week, -7))}><ChevronLeft /></IconButton>
          <Button size="sm" variant="ghost" disabled={current} onClick={() => go(thisWeek)}>This week</Button>
          <IconButton label="Next week" disabled={current} onClick={() => go(addDays(week, 7))}><ChevronRight /></IconButton>
        </div>
      )}>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* The week in numbers */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" role="list" aria-label="The week in numbers">
            <Stat label="Done" value={r.done.length} note={counted ? `${r.onTime} on time${r.late ? `, ${r.late} late` : ''}` : 'Nothing finished yet'} tone={r.done.length ? 'ok' : undefined} />
            <Stat label="Still open" value={r.slipped.length} note={r.slipped.length ? 'Due this week' : 'Nothing slipped'} tone={r.slipped.length ? 'warn' : 'ok'} />
            <Stat label="Older" value={r.older.length} note={r.older.length ? 'Due before this week' : 'No old work'} tone={r.older.length ? 'danger' : undefined} />
            <Stat label="Meetings" value={r.meetings} note={r.meetingMinutes ? formatDuration(r.meetingMinutes) : 'None'} />
          </div>

          <Card title="Done by day" subtitle={counted ? `${Math.round((r.onTime / counted) * 100)} % on time` : undefined}>
            <DoneByDay days={r.days} today={today} />
          </Card>

          <Card title="Didn’t get done" subtitle={r.slipped.length + r.older.length ? `Move it to ${formatDayShort(target)}, finish it, or open it` : undefined}
            action={r.slipped.length + r.older.length > 1 && (
              <Button size="sm" onClick={() => void moveAll([...r.slipped, ...r.older])}><ArrowRight /> Move all {r.slipped.length + r.older.length} to {formatDayShort(target)}</Button>
            )}>
            {r.slipped.length + r.older.length === 0 ? (
              <p className="flex items-center gap-2 py-2 text-[13px] text-ink-2"><CheckCircle2 className="size-4 text-ok" /> Everything due this week is done.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {r.slipped.length > 0 && <TaskRows label="Due this week" tasks={r.slipped} today={today} target={target} name={name}
                  onOpen={ui.openTask} onMove={(t) => void patchOccurrence(t.id, { dueDate: target }, `Moved to ${formatDayShort(target)}`)}
                  onDone={(t) => void patchOccurrence(t.id, { status: 'done' }, 'Marked done')} />}
                {r.older.length > 0 && <TaskRows label="From before this week" tasks={r.older} today={today} target={target} name={name}
                  onOpen={ui.openTask} onMove={(t) => void patchOccurrence(t.id, { dueDate: target }, `Moved to ${formatDayShort(target)}`)}
                  onDone={(t) => void patchOccurrence(t.id, { status: 'done' }, 'Marked done')} />}
              </div>
            )}
          </Card>

          <Finished tasks={r.done} name={name} onOpen={ui.openTask} />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card title="Next week" subtitle={`Week ${isoWeek(next.start).week} · ${range(next.start, addDays(next.start, 6))}`}
            action={<Link to={`/calendar?view=week&date=${next.start}`} className="text-[12.5px] text-accent-ink hover:underline">Open in calendar</Link>}>
            <NextWeekDays days={next.days} busiest={next.busiest} calendar={calendar} />
            {next.due.length > 0 && (
              <ul className="mt-3 divide-y divide-line border-t border-line text-[12.5px]" aria-label="Due next week">
                {next.due.slice(0, 8).map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-1.5">
                    <span className="num w-[4.5rem] shrink-0 text-ink-3">{formatDayShort(t.dueDate).replace(/\s\S+$/, '')}</span>
                    <button className="min-w-0 flex-1 truncate text-left hover:text-accent" onClick={() => ui.openTask(t.id)}>{t.title}<span className="text-ink-3"> · {name(t)}</span></button>
                  </li>
                ))}
                {next.due.length > 8 && <li className="py-1.5 text-ink-3"><Link to={`/calendar?view=week&date=${next.start}`} className="hover:underline">and {next.due.length - 8} more</Link></li>}
              </ul>
            )}
          </Card>

          <Card title="Waiting on clients" subtitle={r.waiting.length ? 'Longest first: chase these before the weekend' : undefined}>
            {r.waiting.length === 0 ? <p className="py-1 text-[13px] text-ink-3">Nothing is waiting for a client.</p> : (
              <ul className="divide-y divide-line text-[12.5px]">
                {r.waiting.slice(0, 10).map((t) => {
                  const d = waitedDays(t, today);
                  return (
                    <li key={t.id} className="flex items-center gap-2 py-1.5">
                      <Hourglass className="size-3.5 shrink-0 text-ink-3" />
                      <button className="min-w-0 flex-1 truncate text-left hover:text-accent" onClick={() => ui.openTask(t.id)}>{t.title}<span className="text-ink-3"> · {name(t)}</span></button>
                      {d !== null && <span className={cn('num shrink-0', d >= 14 ? 'text-danger' : d >= 7 ? 'text-warn' : 'text-ink-3')} title={`Waiting ${d} day${d === 1 ? '' : 's'}`}>{d === 0 ? 'today' : `${d} d`}</span>}
                    </li>
                  );
                })}
                {r.waiting.length > 10 && <li className="py-1.5 text-ink-3"><Link to="/tasks?view=waiting" className="hover:underline">and {r.waiting.length - 10} more</Link></li>}
              </ul>
            )}
          </Card>

          <div className="rounded-xl border border-line bg-surface p-4">
            {reviewed ? (
              <p className="flex items-center gap-2 text-[13px] text-ink-2"><CheckCircle2 className="size-4 text-ok" /> Week {r.week} is reviewed.</p>
            ) : (
              <>
                <p className="text-[13px] font-medium">Done looking?</p>
                <p className="mt-0.5 text-[12.5px] text-ink-3">Marking the week reviewed hides the Friday reminder on Home until next week.</p>
                <Button className="mt-3" variant="primary" onClick={finish}><ClipboardCheck /> Mark week {r.week} reviewed</Button>
              </>
            )}
          </div>
        </div>
      </div>
    </Page>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: number; note: string; tone?: 'ok' | 'warn' | 'danger' }) {
  return (
    <div role="listitem" className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="text-[12px] text-ink-3">{label}</p>
      <p className={cn('num mt-0.5 text-[26px] leading-tight font-semibold tracking-[-0.02em]', tone === 'warn' && value ? 'text-warn' : tone === 'danger' && value ? 'text-danger' : 'text-ink')}>{value}</p>
      <p className={cn('mt-0.5 truncate text-[12px]', tone === 'ok' ? 'text-ok' : 'text-ink-3')}>{note}</p>
    </div>
  );
}

function Card({ title, subtitle, action, children }: { title: string; subtitle?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold tracking-[-0.01em]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[12px] text-ink-3">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Seven thin columns, one series: tasks finished each day. The count sits under the day; a table for screen readers. */
function DoneByDay({ days, today }: { days: ReviewDay[]; today: ISODate }) {
  const max = Math.max(1, ...days.map((d) => d.done));
  return (
    <>
      <div className="grid grid-cols-7 gap-1" aria-hidden>
        {days.map((d) => (
          <div key={d.date} className="flex flex-col items-center gap-1.5" title={`${formatDayShort(d.date)}: ${d.done} done`}>
            <div className="flex h-24 w-full items-end justify-center">
              <div className={cn('w-full max-w-6 rounded-t-[4px]', d.done ? 'bg-(--viz-1)' : 'bg-line')}
                style={{ height: d.done ? `${Math.max(6, (d.done / max) * 100)}%` : 2 }} />
            </div>
            <span className={cn('text-[11.5px]', d.date === today ? 'font-semibold text-ink' : 'text-ink-3')}>{formatWeekdayShort(d.date)}</span>
            <span className="num text-[13px] font-medium text-ink-2">{d.done}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Tasks finished each day</caption>
        <thead><tr><th>Day</th><th>Done</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><td>{formatDayShort(d.date)}</td><td>{d.done}</td></tr>)}</tbody>
      </table>
    </>
  );
}

function TaskRows({ label, tasks, today, target, name, onOpen, onMove, onDone }: {
  label: string; tasks: Occurrence[]; today: ISODate; target: ISODate; name: (t: Occurrence) => string;
  onOpen: (id: string) => void; onMove: (t: Occurrence) => void; onDone: (t: Occurrence) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, 12);
  return (
    <div>
      <p className="mb-1 text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{label} <span className="num">· {tasks.length}</span></p>
      <ul className="divide-y divide-line rounded-lg border border-line" aria-label={label}>
        {shown.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-[13px]">
            <button className="min-w-0 flex-1 basis-48 truncate text-left hover:text-accent" onClick={() => onOpen(t.id)}>
              {t.title}<span className="text-ink-3"> · {name(t)}</span>
            </button>
            <DueDate date={t.dueDate} today={today} open />
            <span className="flex shrink-0 items-center gap-1">
              <Button size="sm" variant="ghost" onClick={() => onMove(t)} aria-label={`Move ${t.title} to ${formatDayShort(target)}`}>
                <CalendarDays /> {formatDayShort(target).replace(/\s\S+$/, '')}
              </Button>
              <IconButton size="sm" label={`Mark ${t.title} done`} onClick={() => onDone(t)}><Check /></IconButton>
            </span>
          </li>
        ))}
      </ul>
      {tasks.length > shown.length && <button className="mt-1.5 text-[12.5px] text-accent-ink hover:underline" onClick={() => setAll(true)}>Show all {tasks.length}</button>}
    </div>
  );
}

function Finished({ tasks, name, onOpen }: { tasks: Occurrence[]; name: (t: Occurrence) => string; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(tasks.length <= 8);
  if (!tasks.length) return null;
  return (
    <Card title={`Finished this week · ${tasks.length}`} action={tasks.length > 8 && <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Show'}</Button>}>
      {open && (
        <ul className="divide-y divide-line text-[12.5px]">
          {tasks.map((t) => {
            const on = doneOn(t)!;
            return (
              <li key={t.id} className="flex items-center gap-2 py-1.5">
                <Check className="size-3.5 shrink-0 text-ok" />
                <button className="min-w-0 flex-1 truncate text-left hover:text-accent" onClick={() => onOpen(t.id)}>{t.title}<span className="text-ink-3"> · {name(t)}</span></button>
                <span className={cn('num shrink-0', on > t.dueDate ? 'text-warn' : 'text-ink-3')} title={on > t.dueDate ? `Due ${formatDayShort(t.dueDate)}` : undefined}>
                  {formatWeekdayShort(on)}{on > t.dueDate ? ' · late' : ''}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function NextWeekDays({ days, busiest, calendar }: { days: ReviewDay[]; busiest: ISODate | null; calendar: Parameters<typeof holidayName>[1] }) {
  // The weekend only when something is on it.
  const shown = days.filter((d, i) => i < 5 || d.due || d.meetings || d.blockMinutes);
  return (
    <ul className="flex flex-col gap-1" aria-label="Next week by day">
      {shown.map((d) => {
        const holiday = d.holiday ? holidayName(d.date, calendar) : null;
        return (
          <li key={d.date} className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px]', d.date === busiest ? 'bg-accent-soft/60' : holiday ? 'bg-warn-soft/60' : 'bg-canvas/60')}>
            <span className="w-[4.5rem] shrink-0 font-medium">{formatDayShort(d.date).replace(/\s\S+$/, '')}</span>
            {holiday ? <span className="min-w-0 flex-1 truncate text-warn">{holiday}</span> : (
              <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 text-ink-2">
                <span className={cn(!d.due && 'text-ink-3')}>{d.due} due</span>
                {d.meetings > 0 && <span className="inline-flex items-center gap-1"><Clock className="size-3 text-ink-3" />{d.meetings} meeting{d.meetings === 1 ? '' : 's'}</span>}
                {d.blockMinutes > 0 && <span className="text-ink-3">{formatDuration(d.blockMinutes)} planned</span>}
              </span>
            )}
            {d.date === busiest && <span className="shrink-0 text-[11.5px] font-medium text-accent-ink">Busiest</span>}
          </li>
        );
      })}
    </ul>
  );
}

// ---- the Friday prompt on Home -----------------------------------------------------------------------------------

const LATER_KEY = 'ledger-review-later';
const laterFor = () => { try { return localStorage.getItem(LATER_KEY); } catch { return null; } };

/** On Friday afternoon (and the weekend), until the week is reviewed or put off. */
export function ReviewPrompt() {
  const { snap, today } = useStore();
  const { navigate } = useRoute();
  const week = startOfWeek(today);
  const [later, setLater] = useState(laterFor);
  const r = useMemo(() => weekReview(snap.occurrences, [], today), [snap.occurrences, today]);
  if (!isReviewTime(today, new Date().getHours()) || snap.workspace.settings.reviewedWeek === week || later === week) return null;
  const dismiss = () => { try { localStorage.setItem(LATER_KEY, week); } catch { /* private mode: hidden until reload */ } setLater(week); };
  const open = r.slipped.length + r.older.length;
  return (
    <div role="region" aria-label="Weekly review" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <ClipboardCheck className="size-5 shrink-0 text-accent-ink" />
      <div className="min-w-[min(100%,260px)] flex-1 text-[13px]">
        <p className="font-medium text-ink">Time for the weekly review</p>
        <p className="text-ink-2">{r.done.length} done this week{open ? `, ${open} still open` : ', nothing left open'}. Five minutes to tidy up and see next week.</p>
      </div>
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="primary" onClick={() => navigate('/review')}>Start review</Button>
        <Button size="sm" variant="ghost" onClick={dismiss}>Not this week</Button>
      </div>
    </div>
  );
}
