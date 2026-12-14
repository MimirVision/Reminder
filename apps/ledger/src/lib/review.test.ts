import { describe, expect, it } from 'vitest';
import { isReviewTime, nextWeek, nextWorkingMonday, waitedDays, weekReview } from './review';
import type { Meeting, Occurrence } from './types';

// Week 51 of 2026: Monday 14 to Sunday 20 December. Fictional tasks.
const task = (o: Partial<Occurrence>): Occurrence => ({
  id: 'x', workspaceId: 'w', clientId: 'c1', scheduleId: null, title: 'Task', description: '', taskType: 'bookkeeping', periodKey: null,
  periodStart: null, periodEnd: null, dueDate: '2026-12-16', scheduledDueDate: null, status: 'todo', priority: 'normal', tags: [],
  completedAt: null, checklist: [], waitingSince: null, createdAt: '', updatedAt: '', ...o,
});
const meeting = (o: Partial<Meeting>): Meeting => ({
  id: 'm', workspaceId: 'w', clientId: null, title: 'Meeting', date: '2026-12-15', start: '10:00', end: '11:30', location: '', notes: '', createdAt: '', updatedAt: '', ...o,
});
// Noon local time, so the date is the same in every time zone the tests run in.
const at = (d: string) => new Date(`${d}T12:00:00`).toISOString();

const tasks = [
  task({ id: 'early', title: 'Done early', dueDate: '2026-12-18', status: 'done', completedAt: at('2026-12-15') }),
  task({ id: 'late', title: 'Done late', dueDate: '2026-12-10', status: 'done', completedAt: at('2026-12-16') }),
  task({ id: 'ahead', title: 'Next week’s, done now', dueDate: '2026-12-22', status: 'done', completedAt: at('2026-12-16') }),
  task({ id: 'lastweek', title: 'Done last week', dueDate: '2026-12-10', status: 'done', completedAt: at('2026-12-09') }),
  task({ id: 'slip', title: 'Slipped', dueDate: '2026-12-17' }),
  task({ id: 'slip2', title: 'Also slipped', dueDate: '2026-12-14', status: 'in_progress' }),
  task({ id: 'old', title: 'Old', dueDate: '2026-12-01' }),
  task({ id: 'wait', title: 'Waiting', dueDate: '2026-12-30', status: 'waiting', waitingSince: at('2026-12-04') }),
  task({ id: 'cancel', title: 'Cancelled', dueDate: '2026-12-17', status: 'cancelled' }),
  task({ id: 'n1', title: 'Next Tue', dueDate: '2026-12-22' }),
  task({ id: 'n2', title: 'Next Tue 2', dueDate: '2026-12-22', plannedOn: '2026-12-21', plannedStart: '09:00', plannedEnd: '10:30' }),
  task({ id: 'n3', title: 'Next Mon', dueDate: '2026-12-21' }),
];
const meetings = [meeting({}), meeting({ id: 'm2', date: '2026-12-21', start: '13:00', end: '13:30' }), meeting({ id: 'm3', date: '2026-12-08' })];

describe('weekReview', () => {
  const r = weekReview(tasks, meetings, '2026-12-18');

  it('covers the ISO week, Monday to Sunday', () => {
    expect([r.start, r.end, r.week, r.year]).toEqual(['2026-12-14', '2026-12-20', 51, 2026]);
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  });

  it('counts what was finished, by day, and whether it was on time', () => {
    expect(r.done.map((t) => t.id)).toEqual(['early', 'late', 'ahead']);
    expect(r.days.map((d) => d.done)).toEqual([0, 1, 2, 0, 0, 0, 0]);
    // "ahead" is due next week, so it doesn't count either way.
    expect([r.onTime, r.late]).toEqual([1, 1]);
  });

  it('lists what slipped, what is older, and who you are waiting for', () => {
    expect(r.slipped.map((t) => t.id)).toEqual(['slip2', 'slip']);
    expect(r.older.map((t) => t.id)).toEqual(['old']);
    expect(r.waiting.map((t) => t.id)).toEqual(['wait']);
  });

  it('adds up the meetings', () => {
    expect([r.meetings, r.meetingMinutes]).toEqual([1, 90]);
    expect(r.days[1]).toMatchObject({ meetings: 1, meetingMinutes: 90 });
  });
});

describe('nextWeek', () => {
  it('shows what is due, meetings and time set aside, and the busiest day', () => {
    const n = nextWeek(tasks, meetings, '2026-12-18', 'NO');
    expect(n.start).toBe('2026-12-21');
    expect(n.due.map((t) => t.id)).toEqual(['n3', 'n1', 'n2']);
    expect(n.days[0]).toMatchObject({ date: '2026-12-21', due: 1, meetings: 1, meetingMinutes: 30, blockMinutes: 90, holiday: false });
    expect(n.days[1].due).toBe(2);
    expect(n.days[4]).toMatchObject({ date: '2026-12-25', holiday: true });
    expect(n.busiest).toBe('2026-12-22');
  });

  it('has no busiest day in an empty week', () => {
    expect(nextWeek([], [], '2026-12-18').busiest).toBeNull();
  });
});

describe('helpers', () => {
  it('moves slipped work to the first working day of next week', () => {
    expect(nextWorkingMonday('2026-12-18')).toBe('2026-12-21');
    // Easter Monday 2027 is a holiday in Norway.
    expect(nextWorkingMonday('2027-03-26', 'NO')).toBe('2027-03-30');
    expect(nextWorkingMonday('2027-03-26', 'none')).toBe('2027-03-29');
  });
  it('counts days waited', () => {
    expect(waitedDays({ waitingSince: at('2026-12-04') }, '2026-12-18')).toBe(14);
    expect(waitedDays({ waitingSince: null }, '2026-12-18')).toBeNull();
  });
  it('knows when it is time to review', () => {
    expect(isReviewTime('2026-12-18', 11)).toBe(false);
    expect(isReviewTime('2026-12-18', 13)).toBe(true);
    expect(isReviewTime('2026-12-19', 8)).toBe(true);
    expect(isReviewTime('2026-12-16', 15)).toBe(false);
  });
});
