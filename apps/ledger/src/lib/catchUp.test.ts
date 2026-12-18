import { describe, expect, it } from 'vitest';
import { overdueQueue, spreadOver, workingDays } from './catchUp';
import type { Occurrence } from './types';

const t = (id: string, dueDate: string, priority: Occurrence['priority'] = 'normal', status: Occurrence['status'] = 'todo') => ({ id, dueDate, priority, status });

describe('catching up on overdue work', () => {
  it('queues open work due before today, most urgent and then oldest first', () => {
    const q = overdueQueue([
      t('a', '2026-12-10'), t('b', '2026-11-01', 'low'), t('c', '2026-12-15', 'urgent'), t('d', '2026-12-01', 'high'),
      t('e', '2026-12-18'), t('f', '2026-12-01', 'normal', 'done'), t('g', '2026-12-02', 'normal', 'waiting'),
    ], '2026-12-18');
    expect(q.map((x) => x.id)).toEqual(['c', 'd', 'g', 'a', 'b']);
  });

  it('counts working days, skipping weekends and Christmas', () => {
    // Fri 18 Dec 2026; 25 and 26 Dec are public holidays (a Friday and a Saturday).
    expect(workingDays('2026-12-18', 6, 'NO')).toEqual(['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28']);
    expect(workingDays('2026-12-19', 2, 'none')).toEqual(['2026-12-21', '2026-12-22']);
  });

  it('spreads tasks so no day gets far more than the others, urgent work first', () => {
    const days = ['2026-12-21', '2026-12-22', '2026-12-23'];
    const already: Record<string, number> = { '2026-12-21': 2 };
    const out = spreadOver([t('a', '2026-12-01'), t('b', '2026-12-02'), t('c', '2026-12-03', 'urgent'), t('d', '2026-12-04')], days, (d) => already[d] ?? 0);
    // The urgent task goes to the emptiest early day; Monday already has two, so it fills last.
    expect(out.get('c')).toBe('2026-12-22');
    const per = days.map((d) => (already[d] ?? 0) + [...out.values()].filter((x) => x === d).length);
    expect(Math.max(...per) - Math.min(...per)).toBeLessThanOrEqual(1);
    expect(out.size).toBe(4);
  });

  it('gives nothing back without days to spread over', () => {
    expect(spreadOver([t('a', '2026-12-01')], [], () => 0).size).toBe(0);
  });
});
