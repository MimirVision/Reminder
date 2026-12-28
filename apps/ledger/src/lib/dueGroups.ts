// A list of tasks by date, in the words people plan with: Overdue, Today, Tomorrow, This week, Next week, then month by
// month. One heading per day would make a long list mostly headings.
import { addDays, isWeekend, isoWeek, maxDate, parts, startOfMonth, startOfWeek, type ISODate } from './dates';
import { formatDayShort, formatMonth, formatMonthName } from './format';

export interface DueGroup {
  key: string;
  label: string;
  /** The date or week it covers, said quietly beside the label. */
  detail?: string;
  /** The first day it can hold: groups in this order are in date order. */
  from: ISODate;
  /** The day a task added to this group gets, when the group makes that clear. */
  due?: ISODate;
}

const sameMonth = (a: ISODate, b: ISODate) => a.slice(0, 7) === b.slice(0, 7);
const month = (d: ISODate, today: ISODate) => (parts(d)[0] === parts(today)[0] ? formatMonthName(d) : formatMonth(d));
const firstWorkday = (from: ISODate) => { let d = from; while (isWeekend(d)) d = addDays(d, 1); return d; };

/** The group a date belongs to. `late` is for open work past its date; finished work goes under when it was. */
export function dueGroup(date: ISODate, today: ISODate, late = false): DueGroup {
  const monday = startOfWeek(today), nextMonday = addDays(monday, 7), after = addDays(monday, 14);
  const week = (d: ISODate) => `Week ${isoWeek(d).week}`;
  if (date < today) {
    if (late) return { key: 'overdue', label: 'Overdue', from: '0000-01-01' };
    if (date === addDays(today, -1)) return { key: 'yesterday', label: 'Yesterday', detail: formatDayShort(date), from: date };
    if (date >= monday) return { key: 'earlier-this-week', label: 'Earlier this week', detail: week(today), from: monday };
    const last = addDays(monday, -7);
    if (date >= last) return { key: 'last-week', label: 'Last week', detail: week(last), from: last };
    // Its own key: "Earlier in January" and "Later in January" can both be on screen.
    return { key: `past-${date.slice(0, 7)}`, label: sameMonth(date, today) ? `Earlier in ${month(date, today)}` : month(date, today), from: startOfMonth(date) };
  }
  const tomorrow = addDays(today, 1);
  if (date === today) return { key: 'today', label: 'Today', detail: formatDayShort(date), from: date, due: date };
  if (date === tomorrow) return { key: 'tomorrow', label: 'Tomorrow', detail: formatDayShort(date), from: date, due: date };
  if (date < nextMonday) {
    // "This week" to an office means by Friday.
    const friday = addDays(monday, 4), from = addDays(today, 2);
    return { key: 'this-week', label: 'This week', detail: week(today), from, due: friday >= from ? friday : undefined };
  }
  if (date < after) {
    const from = maxDate(nextMonday, addDays(today, 2));
    return { key: 'next-week', label: 'Next week', detail: week(nextMonday), from, due: firstWorkday(from) };
  }
  // The rest of a month that has already begun, or that next week already covers part of, is what is left of it.
  const begun = sameMonth(date, addDays(after, -1));
  return { key: `m-${date.slice(0, 7)}`, label: begun ? `Later in ${month(date, today)}` : month(date, today), from: begun ? after : startOfMonth(date) };
}
