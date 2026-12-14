// The weekly review (Friday, usually): what got done, what slipped, who you are waiting for, and what next week holds.
// Pure functions of the tasks, meetings and a week, so each is tested.
import { addDays, diffDays, isoWeek, localISODate, startOfWeek, type ISODate } from './dates';
import { isHoliday, type HolidayCalendar } from './holidays';
import { durationMinutes } from './meetings';
import { isOpen, type Meeting, type Occurrence } from './types';

export const doneOn = (o: Pick<Occurrence, 'completedAt'>): ISODate | null => (o.completedAt ? localISODate(new Date(o.completedAt)) : null);

export interface ReviewDay {
  date: ISODate;
  /** Finished that day. */
  done: number;
  /** Due that day (any status). */
  due: number;
  meetings: number;
  /** Minutes in meetings. */
  meetingMinutes: number;
  /** Time set aside for tasks, in minutes. */
  blockMinutes: number;
  holiday: boolean;
}

export interface WeekReview {
  start: ISODate;
  end: ISODate;
  week: number;
  year: number;
  days: ReviewDay[];
  done: Occurrence[];
  /** Of the finished ones with a due date in or before the week: how many were finished by it. */
  onTime: number;
  late: number;
  /** Due this week and still open. */
  slipped: Occurrence[];
  /** Due before this week and still open. */
  older: Occurrence[];
  /** Waiting for a client, longest first. */
  waiting: Occurrence[];
  meetings: number;
  meetingMinutes: number;
}

const byDue = (a: Occurrence, b: Occurrence) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);

function daysOf(start: ISODate, tasks: Occurrence[], meetings: Meeting[], cal: HolidayCalendar): ReviewDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const ms = meetings.filter((m) => m.date === date);
    return {
      date,
      done: tasks.filter((t) => t.status === 'done' && doneOn(t) === date).length,
      due: tasks.filter((t) => t.dueDate === date && t.status !== 'cancelled').length,
      meetings: ms.length,
      meetingMinutes: ms.reduce((n, m) => n + Math.max(0, durationMinutes(m)), 0),
      blockMinutes: tasks.filter((t) => isOpen(t.status) && t.plannedOn === date && t.plannedStart && t.plannedEnd)
        .reduce((n, t) => n + Math.max(0, durationMinutes({ start: t.plannedStart!, end: t.plannedEnd! })), 0),
      holiday: isHoliday(date, cal),
    };
  });
}

/** The review of the week that contains `anyDay`. */
export function weekReview(tasks: Occurrence[], meetings: Meeting[], anyDay: ISODate, cal: HolidayCalendar = 'none'): WeekReview {
  const start = startOfWeek(anyDay);
  const end = addDays(start, 6);
  const { week, year } = isoWeek(start);
  const inWeek = (d: ISODate | null) => !!d && d >= start && d <= end;
  const done = tasks.filter((t) => t.status === 'done' && inWeek(doneOn(t))).sort((a, b) => (doneOn(a)! < doneOn(b)! ? -1 : doneOn(a)! > doneOn(b)! ? 1 : byDue(a, b)));
  const counted = done.filter((t) => t.dueDate <= end);
  const onTime = counted.filter((t) => doneOn(t)! <= t.dueDate).length;
  const ms = meetings.filter((m) => inWeek(m.date));
  return {
    start, end, week, year,
    days: daysOf(start, tasks, meetings, cal),
    done, onTime, late: counted.length - onTime,
    slipped: tasks.filter((t) => isOpen(t.status) && inWeek(t.dueDate)).sort(byDue),
    older: tasks.filter((t) => isOpen(t.status) && t.dueDate < start).sort(byDue),
    waiting: tasks.filter((t) => t.status === 'waiting').sort((a, b) => (a.waitingSince ?? a.dueDate).localeCompare(b.waitingSince ?? b.dueDate) || byDue(a, b)),
    meetings: ms.length,
    meetingMinutes: ms.reduce((n, m) => n + Math.max(0, durationMinutes(m)), 0),
  };
}

export interface NextWeek {
  start: ISODate;
  days: ReviewDay[];
  /** Open tasks due next week. */
  due: Occurrence[];
  /** The working day with the most due (and meetings as a tiebreak), if any. */
  busiest: ISODate | null;
}

/** What the week after `anyDay`'s week holds. */
export function nextWeek(tasks: Occurrence[], meetings: Meeting[], anyDay: ISODate, cal: HolidayCalendar = 'none'): NextWeek {
  const start = addDays(startOfWeek(anyDay), 7);
  const end = addDays(start, 6);
  const due = tasks.filter((t) => isOpen(t.status) && t.dueDate >= start && t.dueDate <= end).sort(byDue);
  const days = daysOf(start, tasks.filter((t) => t.status !== 'cancelled'), meetings, cal).map((d) => ({ ...d, due: due.filter((t) => t.dueDate === d.date).length }));
  const busiest = days.filter((d) => d.due + d.meetings > 0).sort((a, b) => b.due - a.due || b.meetings - a.meetings || a.date.localeCompare(b.date))[0]?.date ?? null;
  return { start, days, due, busiest };
}

/** Where a slipped task goes by default: the first working day of next week. */
export function nextWorkingMonday(anyDay: ISODate, cal: HolidayCalendar = 'none'): ISODate {
  let d = addDays(startOfWeek(anyDay), 7);
  for (let i = 0; i < 7 && isHoliday(d, cal); i++) d = addDays(d, 1);
  return d;
}

/** How many days a task has waited for the client, or null when Ledger doesn't know since when. */
export function waitedDays(t: Pick<Occurrence, 'waitingSince'>, today: ISODate): number | null {
  if (!t.waitingSince) return null;
  return Math.max(0, diffDays(today, localISODate(new Date(t.waitingSince))));
}

/** It's the end of the week: Friday from noon, or the weekend. */
export const isReviewTime = (today: ISODate, hour: number) => {
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  return (wd === 5 && hour >= 12) || wd === 6 || wd === 0;
};
