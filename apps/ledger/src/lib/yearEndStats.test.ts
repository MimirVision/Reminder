import { describe, expect, it } from 'vitest';
import type { Occurrence } from './types';
import { milestoneViews, newYearEnd, seasonTasks, type MilestoneEntry, type MilestoneKey, type YearEndData, type YearEndProfile } from './yearEnd';
import { averageMargin, byForm, checklistMatrix, doneDay, mostOpen, seasonPace, stepProgress, vsLastYear, weekAhead } from './yearEndStats';

const AS: YearEndProfile = { form: 'AS', audited: false, employees: true, vat: true, inventory: false, projects: false, car: false };
const ENK: YearEndProfile = { ...AS, form: 'ENK', employees: false };

const data = (profile: YearEndProfile, milestones: Partial<Record<MilestoneKey, MilestoneEntry>> = {}, patch: Partial<YearEndData> = {}): YearEndData =>
  ({ ...newYearEnd(profile), milestones, ...patch });
const views = (d: YearEndData, today: string, year = 2026, tasks: Occurrence[] = []) =>
  milestoneViews({ year, today, data: d, tasks: seasonTasks('c', year, tasks), documents: [] });

describe('step progress', () => {
  it('splits each step into done, overdue, in progress and to do, leaving out what doesn’t apply', () => {
    const today = '2027-02-10';
    const a = views(data(AS, { docs: { state: 'done', on: '2027-01-20' }, payroll: { state: 'doing' } }), today);
    const b = views(data(ENK, { docs: { state: 'doing' } }), today);
    const s = stepProgress([{ views: a }, { views: b }]);
    expect(s.find((x) => x.key === 'docs')).toEqual({ key: 'docs', total: 2, done: 1, doing: 0, overdue: 1, todo: 0 });
    // Payroll applies only to the AS, and is overdue (31 January) though started.
    expect(s.find((x) => x.key === 'payroll')).toEqual({ key: 'payroll', total: 1, done: 0, doing: 0, overdue: 1, todo: 0 });
    expect(s.find((x) => x.key === 'taxReturn')).toMatchObject({ total: 2, todo: 2 });
    expect(s.some((x) => x.key === 'auditor')).toBe(false);
  });
});

describe('season pace', () => {
  const today = '2027-02-15';
  const now = [{ views: views(data(AS, { docs: { state: 'done', on: '2027-01-10' }, payroll: { state: 'done', on: '2027-01-29' } }), today) }];
  const last = [{ views: views(data(AS, { docs: { state: 'done', on: '2026-01-05' }, payroll: { state: 'done', on: '2026-01-25' }, shareholders: { state: 'done', on: '2026-01-30' }, closing: { state: 'done', on: '2026-03-20' } }), today, 2025) }];

  it('draws this season up to today and last season a year on', () => {
    const p = seasonPace(2026, today, now, last);
    expect(p.now[0]).toEqual({ date: '2026-12-01', share: 0 });
    expect(p.now.at(-1)).toEqual({ date: today, share: 2 / 9 });
    expect(p.last[0].date).toBe('2026-12-01');
    expect(p.last.at(-1)).toEqual({ date: '2027-11-30', share: 4 / 9 });
    expect(p.nowShare).toBeCloseTo(2 / 9);
    // By 15 February last year: docs, payroll and the shareholder register.
    expect(p.lastShare).toBeCloseTo(3 / 9);
  });

  it('has no last season without one, and nothing drawn before the season starts', () => {
    expect(seasonPace(2026, today, now, []).last).toEqual([]);
    expect(seasonPace(2026, today, now, []).lastShare).toBeNull();
    expect(seasonPace(2026, '2026-11-20', now, last).now).toEqual([]);
  });

  it('dates a done step without its own date by its due date, never after today', () => {
    const v = views(data(AS, { closing: { state: 'done' } }), today).find((x) => x.key === 'closing')!;
    expect(doneDay(v, today)).toBe(today);
    expect(doneDay(v, '2027-12-01')).toBe('2027-04-15');
  });

  it('compares each step now with the same day last year', () => {
    const rows = [{ views: now[0].views, prev: last[0] }];
    const c = vsLastYear(rows, today);
    expect(c.find((x) => x.key === 'shareholders')).toEqual({ key: 'shareholders', now: { done: 0, total: 1 }, last: { done: 1, total: 1 } });
    expect(c.find((x) => x.key === 'closing')).toEqual({ key: 'closing', now: { done: 0, total: 1 }, last: { done: 0, total: 1 } });
    expect(vsLastYear([{ views: now[0].views, prev: null }], today)[0].last).toBeNull();
  });

  it('averages how early each step was finished', () => {
    // Documents: 26 days before 31 January; payroll 6 days before.
    expect(averageMargin(last)).toMatchObject({ docs: 26, payroll: 6 });
  });
});

describe('checklist across clients', () => {
  const ticked = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { done: true }]));
  it('counts each phase, and the items most often left open', () => {
    const a = data(AS, {}, { checklist: ticked(['books-bank', 'books-ledgers']) });
    const b = data(AS, {}, { checklist: { 'books-bank': { done: true }, 'books-ledgers': { na: true } } });
    const m = checklistMatrix([{ clientId: 'a', data: a }, { clientId: 'b', data: b }]);
    expect(m[0].phases.books.done).toBe(2);
    expect(m[1].phases.books.total).toBe(m[0].phases.books.total - 1);
    const open = mostOpen([{ clientId: 'a', data: a }, { clientId: 'b', data: b }]);
    expect(open.some((i) => i.id === 'books-bank')).toBe(false);
    expect(open.find((i) => i.id === 'books-ledgers')).toBeUndefined();
    expect(open[0]).toMatchObject({ open: ['a', 'b'], of: 2 });
  });
});

describe('the coming days', () => {
  it('lists who is planned this week and what falls due soon', () => {
    const today = '2027-01-20';
    const planned = data(AS, {}, { plannedWeek: '2027-01-11', planWeeks: 2, estHours: 12 });
    const later = data(AS, {}, { plannedWeek: '2027-02-01', planWeeks: 1 });
    const a = weekAhead([
      { clientId: 'a', data: planned, views: views(planned, today) },
      { clientId: 'b', data: later, views: views(later, today) },
    ], today);
    expect(a.planned).toEqual([{ clientId: 'a', hours: 6, week: '2027-01-11', weeks: 2 }]);
    // Documents and payroll (31 Jan), then the shareholder register (1 Feb): by date, then step order.
    expect(a.due.map((d) => `${d.clientId}:${d.key}`)).toEqual(['a:docs', 'b:docs', 'a:payroll', 'b:payroll', 'a:shareholders', 'b:shareholders']);
    expect(a.due[0].days).toBe(11);
  });
});

describe('by company form', () => {
  it('groups clients, steps and hours by form', () => {
    const rows = [data(AS), data(AS, { docs: { state: 'done' } }), data(ENK)].map((d) => ({ data: d, views: views(d, '2027-01-10') }));
    const f = byForm(rows);
    expect(f.map((x) => x.form)).toEqual(['AS', 'ENK']);
    expect(f[0]).toMatchObject({ clients: 2, done: 1 });
    expect(f[1].hours).toBe(5);
  });
});
