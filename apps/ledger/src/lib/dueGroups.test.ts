import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { dueGroup } from './dueGroups';

const label = (d: string, today: string, late = false) => dueGroup(d, today, late).label;

describe('dueGroup', () => {
  // Wednesday 14 October 2026, week 42.
  const today = '2026-10-14';
  it('names the days and weeks around today', () => {
    expect(label('2026-10-14', today)).toBe('Today');
    expect(label('2026-10-15', today)).toBe('Tomorrow');
    expect(label('2026-10-16', today)).toBe('This week');
    expect(label('2026-10-18', today)).toBe('This week');
    expect(label('2026-10-19', today)).toBe('Next week');
    expect(label('2026-10-25', today)).toBe('Next week');
    expect(label('2026-10-26', today)).toBe('Later in October');
    expect(label('2026-11-01', today)).toBe('November');
    expect(label('2027-02-10', today)).toBe('February 2027');
  });
  it('puts open work past its date in one group, and finished work under when it was', () => {
    expect(label('2026-10-13', today, true)).toBe('Overdue');
    expect(label('2025-01-01', today, true)).toBe('Overdue');
    expect(label('2026-10-13', today)).toBe('Yesterday');
    expect(label('2026-10-12', today)).toBe('Earlier this week');
    expect(label('2026-10-11', today)).toBe('Last week');
    expect(label('2026-10-04', today)).toBe('Earlier in October');
    expect(label('2026-09-30', today)).toBe('September');
    expect(label('2025-12-10', today)).toBe('December 2025');
  });
  it('says which date or week a group covers', () => {
    expect(dueGroup('2026-10-14', today).detail).toBe('Wed 14 Oct');
    expect(dueGroup('2026-10-16', today).detail).toBe('Week 42');
    expect(dueGroup('2026-10-20', today).detail).toBe('Week 43');
    expect(dueGroup('2026-12-28', '2026-12-28').detail).toBe('Mon 28 Dec');
    expect(dueGroup('2027-01-05', '2026-12-28').detail).toBe('Week 1');
  });
  it('gives a task added to a group a sensible day', () => {
    expect(dueGroup('2026-10-14', today).due).toBe('2026-10-14');
    expect(dueGroup('2026-10-17', today).due).toBe('2026-10-16'); // Friday
    expect(dueGroup('2026-10-22', today).due).toBe('2026-10-19'); // Monday
    expect(dueGroup('2026-11-20', today).due).toBeUndefined();
    expect(dueGroup('2026-10-10', '2026-10-08').due).toBeUndefined(); // On a Thursday, what is left is the weekend.
    expect(dueGroup('2026-10-20', '2026-10-18').due).toBe('2026-10-20'); // On a Sunday, Monday is "Tomorrow".
  });
  it('covers every date once, in order, whatever day today is', () => {
    for (let i = 0; i < 366; i++) {
      const now = addDays('2026-01-01', i);
      let last = '';
      const seen = new Set<string>();
      for (let n = -80; n <= 120; n++) {
        const g = dueGroup(addDays(now, n), now);
        if (g.key === last) continue;
        expect(seen.has(g.key), `${now}: ${g.key} comes back`).toBe(false);
        seen.add(g.key);
        last = g.key;
        expect(g.from <= addDays(now, n), `${now}: ${g.label} starts ${g.from}`).toBe(true);
      }
      expect(seen.size).toBeGreaterThan(5);
    }
  });
  it('orders groups by their first day', () => {
    for (let i = 0; i < 60; i++) {
      const now = addDays('2026-12-01', i);
      let prev = '';
      for (let n = -80; n <= 120; n++) {
        const { from } = dueGroup(addDays(now, n), now);
        expect(from >= prev, `${now} ${n}: ${from} after ${prev}`).toBe(true);
        prev = from;
      }
    }
  });
});
