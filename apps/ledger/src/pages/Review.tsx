// The weekly review: on a Friday afternoon, look back at the week (what got done, what slipped), move what slipped to
// next week, see who you are waiting for, and look ahead. Everything is computed by lib/review.ts.
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Check, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { Page } from '../components/Shell';
import { CompleteToggle } from '../components/TaskTable';
import { useUI } from '../components/ui-state';
import { WaitingRows } from '../components/WaitingRows';
import { useStore } from '../data/store';
import { addDays, diffDays, isISODate, isoWeek, minutesNow, startOfWeek, type ISODate } from '../lib/dates';
import { formatDayNumber, formatDayShort, formatRange } from '../lib/format';
import { holidayName } from '../lib/holidays';
import { formatDuration } from '../lib/meetings';
import { doneOn, isReviewTime, nextWeek, nextWorkingMonday, weekReview } from '../lib/review';
import type { Occurrence } from '../lib/types';
import { Link, useRoute } from '../router';
import { ClientAvatar } from '../ui/avatar';
import { DueDate, Pill } from '../ui/badges';
import { Button } from '../ui/button';
import { Card, CardHead } from '../ui/card';
import { cn } from '../ui/cn';
import { DayBars } from '../ui/daybars';
import { Notice } from '../ui/notice';
import { PeriodNav } from '../ui/period';
import { statGrid, StatTile } from '../ui/stats';
import { QuietLine } from '../ui/states';
import { useToast } from '../ui/toast';

const linkCls = 'rounded text-small font-medium text-accent hover:underline';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const hourNow = () => Math.floor(minutesNow() / 60);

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
  // Until Friday afternoon the week isn't over, and what is open hasn't slipped.
  const over = !current || isReviewTime(today, hourNow());
  const reviewed = snap.workspace.settings.reviewedWeek === week;
  const go = (w: ISODate) => navigate(w === thisWeek ? '/review' : `/review?week=${w}`);

  const moveAll = async (tasks: Occurrence[]) => {
    const before = tasks.map((t) => ({ id: t.id, dueDate: t.dueDate }));
    const n = await run(async (repo) => { for (const t of tasks) await repo.updateOccurrence(t.id, { dueDate: target }); return tasks.length; });
    if (n) {
      toast.show(`${plural(n, 'task')} moved to ${formatDayShort(target)}`, {
        undo: () => void run(async (repo) => { for (const b of before) await repo.updateOccurrence(b.id, { dueDate: b.dueDate }); return true; }),
      });
    }
  };
  const finish = () => void saveSettings({ reviewedWeek: week }).then((ok) => ok && toast.show(`Week ${r.week} reviewed. Have a good weekend.`));

  const counted = r.onTime + r.late;
  const left = [...r.slipped, ...r.older];
  const move = (t: Occurrence) => (
    <Button size="sm" variant="ghost" className="-mr-2 shrink-0 text-ink-2" title={`Move to ${formatDayShort(target)}`} aria-label={`Move ${t.title} to ${formatDayShort(target)}`}
      onClick={() => void patchOccurrence(t.id, { dueDate: target }, `Moved to ${formatDayShort(target)}`)}>
      <ArrowRight /> {formatDayNumber(target)}
    </Button>
  );
  const nextLink = `/calendar?view=week&date=${next.start}`;
  // The weekend only when something is on it.
  const ahead = next.days.filter((d, i) => i < 5 || d.due || d.meetings || d.blockMinutes);

  return (
    <Page title="Weekly review" docTitle={`Weekly review · week ${r.week}`}
      subtitle={<span className="num">Week {r.week} · {formatRange(r.start, r.end)}</span>}
      titleExtra={reviewed && <Pill tone="ok"><Check strokeWidth={2.5} /> Reviewed</Pill>}
      actions={<PeriodNav unit="week" now="This week" atNow={current} atEnd={current} onMove={(n) => go(addDays(week, 7 * n))} onNow={() => go(thisWeek)} />}>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card as="section" aria-label="The week in numbers">
            <div role="list" className={statGrid}>
              <StatTile label="Done" value={r.done.length} tone="ok" detail={counted ? `${r.onTime} on time${r.late ? `, ${r.late} late` : ''}` : r.done.length ? 'ahead of time' : 'nothing finished yet'} />
              <StatTile label={over ? 'Not done' : 'Still to do'} value={r.slipped.length} tone={over ? 'warn' : undefined} detail={r.slipped.length ? 'due this week' : 'nothing slipped'} />
              <StatTile label="From before" value={r.older.length} tone="danger" detail={r.older.length ? `oldest ${plural(diffDays(today, r.older[0].dueDate), 'day')} late` : 'no old work'} />
              <StatTile label="Meetings" value={r.meetings} detail={r.meetingMinutes ? formatDuration(r.meetingMinutes) : 'none'} />
            </div>
            {r.done.length > 0 && (
              <div className="border-t border-line px-[18px] pt-3.5 pb-3">
                <p className="mb-1.5 text-small font-medium text-ink-2">Finished each day{counted > 0 && <span className="num ml-2 font-normal text-ink-3">{Math.round((r.onTime / counted) * 100)}% on time</span>}</p>
                <DayBars caption="Tasks finished each day" unit="Done" days={r.days.map((d) => ({ date: d.date, value: d.done, strong: d.date === today }))} />
              </div>
            )}
          </Card>

          <Card as="section" aria-label={over ? 'Didn’t get done' : 'Still to do'}>
            <CardHead title={over ? 'Didn’t get done' : 'Still to do'} count={left.length || undefined}
              actions={left.length > 1 && <Button size="sm" onClick={() => void moveAll(left)}><ArrowRight /> Move all {left.length} to {formatDayShort(target)}</Button>} />
            {left.length === 0 ? <QuietLine icon={CheckCircle2} good>Everything due this week is done.</QuietLine> : <>
              {r.slipped.length > 0 && <Rows label="Due this week" tasks={r.slipped} aside={move} date={(t) => <DueDate date={t.dueDate} today={today} open />} />}
              {r.older.length > 0 && <Rows label="From before this week" tasks={r.older} aside={move} date={(t) => <DueDate date={t.dueDate} today={today} open />} />}
            </>}
          </Card>

          {r.done.length > 0 && (
            <Card as="section" aria-label="Finished this week">
              <CardHead title="Finished this week" count={r.done.length} />
              <Rows tasks={r.done} limit={8} date={(t) => {
                const on = doneOn(t)!;
                return <span className="num text-small text-ink-3" title={on > t.dueDate ? `Due ${formatDayShort(t.dueDate)}` : undefined}>{formatDayNumber(on)}{on > t.dueDate && <span className="ml-1.5 text-warn">late</span>}</span>;
              }} />
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card as="section" aria-label="Next week">
            <CardHead title="Next week" count={formatRange(next.start, addDays(next.start, 6))} rule={false} actions={<Link to={nextLink} className={linkCls}>Open in calendar</Link>} />
            <div className="px-3.5 pb-3.5">
              <DayBars quiet height={52} caption={`Due each day in week ${isoWeek(next.start).week}`} unit="Due" days={ahead.map((d) => {
                const holiday = d.holiday ? holidayName(d.date, calendar) : null;
                return { date: d.date, value: d.due, strong: d.date === next.busiest, note: holiday ? <span title={holiday}>Holiday</span> : (d.meetingMinutes ? <>{formatDuration(d.meetingMinutes)}<span className="sr-only"> in meetings</span></> : undefined) };
              })} />
            </div>
            {next.due.length > 0 && (
              <ul className="divide-y divide-line/70 border-t border-line" aria-label="Due next week">
                {next.due.slice(0, 8).map((t, i, all) => {
                  const c = clientById.get(t.clientId);
                  return (
                    <li key={t.id}>
                      <button onClick={() => ui.openTask(t.id)} className="flex w-full items-center gap-3 px-[18px] py-2 text-left transition-colors hover:bg-hover/70">
                        {c && <ClientAvatar id={c.id} name={c.name} />}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-body font-medium">{t.title}</span>
                          <span className="truncate text-small text-ink-3">{c?.name}</span>
                        </span>
                        {/* The day is said once, on its first task. */}
                        <span className={cn('num shrink-0 text-small text-ink-2', all[i - 1]?.dueDate === t.dueDate && 'sr-only')}>{formatDayNumber(t.dueDate)}</span>
                      </button>
                    </li>
                  );
                })}
                {next.due.length > 8 && <li><Link to={nextLink} className="flex h-9 items-center px-[18px] text-small font-medium text-ink-3 hover:bg-hover/70 hover:text-ink">{next.due.length - 8} more</Link></li>}
              </ul>
            )}
          </Card>

          <Card as="section" aria-label="Waiting on clients">
            <CardHead title="Waiting on clients" count={r.waiting.length || undefined} actions={r.waiting.length > 8 && <Link to="/tasks?view=waiting" className={linkCls}>View all</Link>} />
            {r.waiting.length ? <WaitingRows tasks={r.waiting.slice(0, 8)} /> : <QuietLine icon={CheckCircle2} good>Nothing is waiting on a client.</QuietLine>}
          </Card>

          <Card as="section" aria-label="Finish the review" className="px-[18px] py-4">
            {reviewed ? (
              <p className="flex items-center gap-2.5 text-body text-ink-2"><CheckCircle2 className="size-[18px] shrink-0 text-ok" /> Week {r.week} is reviewed.</p>
            ) : (
              <>
                <p className="text-title font-semibold">That’s the week</p>
                <p className="mt-1 text-small text-pretty text-ink-3">Marking it reviewed puts away the reminder on Home until next Friday.</p>
                <Button className="mt-3.5" variant={over && current ? 'primary' : 'secondary'} onClick={finish}><ClipboardCheck /> Mark week {r.week} reviewed</Button>
              </>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}

/** Tasks in the page's own columns: tick, title, client, date, and what can be done with it. */
function Rows({ label, tasks, date, aside, limit = 12 }: { label?: string; tasks: Occurrence[]; date: (t: Occurrence) => ReactNode; aside?: (t: Occurrence) => ReactNode; limit?: number }) {
  const { clientById } = useStore();
  const ui = useUI();
  const [all, setAll] = useState(false);
  // One or two more are simply shown: a button for them would take as much room.
  const shown = all || tasks.length <= limit + 2 ? tasks : tasks.slice(0, limit);
  return (
    <>
      {label && <h3 className="flex h-9 items-center gap-2 border-b border-line/70 bg-band px-[18px] text-small font-semibold not-first:border-t">{label}<span className="num font-normal text-ink-3">{tasks.length}</span></h3>}
      {/* One line where the card has room for it, else the client and the date go under the title. */}
      <ul className="@container divide-y divide-line/70" aria-label={label}>
        {shown.map((t) => {
          const c = clientById.get(t.clientId);
          return (
            <li key={t.id} className="flex min-h-(--row-h) items-center gap-3 px-[18px] py-1.5 hover:bg-hover/60">
              <CompleteToggle task={t} />
              <button onClick={() => ui.openTask(t.id)} className="flex min-w-0 flex-1 flex-col text-left @min-[44rem]:flex-row @min-[44rem]:items-center @min-[44rem]:gap-3">
                <span className="max-w-full min-w-0 truncate text-body font-medium @min-[44rem]:flex-1">{t.title}</span>
                <span className="flex max-w-full min-w-0 items-center gap-2 @min-[44rem]:contents">
                  <span className="flex min-w-0 items-center gap-2 text-small text-ink-2 @min-[44rem]:w-48 @min-[44rem]:shrink-0">{c && <ClientAvatar id={c.id} name={c.name} size="xs" className="@max-[44rem]:hidden" />}<span className="truncate">{c?.name}</span></span>
                  <span className={cn('shrink-0', aside ? '@min-[44rem]:w-[118px]' : '@min-[44rem]:w-24 @min-[44rem]:text-right')}>{date(t)}</span>
                </span>
              </button>
              {aside?.(t)}
            </li>
          );
        })}
      </ul>
      {tasks.length > shown.length && <button className="h-10 w-full border-t border-line/70 px-[18px] text-left text-small font-medium text-accent hover:bg-hover/60" onClick={() => setAll(true)}>Show all {tasks.length}</button>}
    </>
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
  if (!isReviewTime(today, hourNow()) || snap.workspace.settings.reviewedWeek === week || later === week) return null;
  const dismiss = () => { try { localStorage.setItem(LATER_KEY, week); } catch { /* private mode: hidden until reload */ } setLater(week); };
  const open = r.slipped.length + r.older.length;
  return (
    <Notice icon={ClipboardCheck} label="Weekly review" title="Time for the weekly review" className="mb-5" actions={<>
      <Button size="sm" variant="ghost" onClick={dismiss}>Not this week</Button>
      <Button size="sm" onClick={() => navigate('/review')}>Start review</Button>
    </>}>
      {r.done.length} done this week{open ? `, ${open} still open` : ', nothing left open'}. Five minutes to tidy up and see next week.
    </Notice>
  );
}
