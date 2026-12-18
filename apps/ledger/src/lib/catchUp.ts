// Catching up on overdue work: going through it one task at a time, and spreading what is left over the next working
// days instead of piling it all on one. Pure, so the rules are tested.
import { addDays, type ISODate } from './dates';
import { isBusinessDay, type HolidayCalendar } from './holidays';
import { PRIORITY_RANK } from './labels';
import { isOpen, type Occurrence } from './types';

type Task = Pick<Occurrence, 'id' | 'dueDate' | 'priority' | 'status'>;

/** Open work due before today, most urgent first: priority, then the oldest. */
export function overdueQueue<T extends Task>(tasks: T[], today: ISODate): T[] {
  return tasks
    .filter((t) => isOpen(t.status) && t.dueDate < today)
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}

/** The next `n` working days from `from` (included when it is one), skipping weekends and public holidays. */
export function workingDays(from: ISODate, n: number, cal: HolidayCalendar): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from, guard = 0; out.length < n && guard < n * 3 + 30; d = addDays(d, 1), guard++) if (isBusinessDay(d, cal)) out.push(d);
  return out;
}

/**
 * New due dates that spread `tasks` over `days`, so no day gets far more than the others. Each day starts with the
 * open work already due on it (`load`); the most urgent task goes first, each to the day with the least on it (the
 * earliest of those), so urgent work lands early and the rest evens out.
 */
export function spreadOver<T extends Task>(tasks: T[], days: ISODate[], load: (d: ISODate) => number): Map<string, ISODate> {
  const out = new Map<string, ISODate>();
  if (!days.length) return out;
  const count = new Map(days.map((d) => [d, load(d)]));
  const order = [...tasks].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  for (const t of order) {
    let best = days[0];
    for (const d of days) if (count.get(d)! < count.get(best)!) best = d;
    out.set(t.id, best);
    count.set(best, count.get(best)! + 1);
  }
  return out;
}
