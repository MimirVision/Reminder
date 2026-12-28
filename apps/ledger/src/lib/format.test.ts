import { describe, expect, it } from 'vitest';
import { formatDayNumber, formatDue, formatRange } from './format';

describe('formatRange', () => {
  it('says the month once when both days are in it', () => {
    expect(formatRange('2026-12-14', '2026-12-20')).toBe('14–20 Dec');
  });
  it('says both months across a month or a year', () => {
    expect(formatRange('2026-11-30', '2026-12-06')).toBe('30 Nov – 6 Dec');
    expect(formatRange('2026-12-28', '2027-01-03')).toBe('28 Dec – 3 Jan');
  });
  it('does not take the same month of two years for one month', () => {
    expect(formatRange('2026-12-14', '2027-12-20')).toBe('14 Dec – 20 Dec');
  });
});

describe('formatDue', () => {
  it('names the days around today', () => {
    expect(formatDue('2026-12-28', '2026-12-28')).toBe('Today');
    expect(formatDue('2026-12-29', '2026-12-28')).toBe('Tomorrow');
    expect(formatDue('2026-12-27', '2026-12-28')).toBe('Yesterday');
  });
  it('says the year only when the date is in another one and far away', () => {
    expect(formatDue('2027-01-08', '2026-12-28')).toBe('Fri 8 Jan');
    expect(formatDue('2027-09-03', '2026-12-28')).toBe('3 Sept 2027');
  });
});

it('formatDayNumber leaves the month out', () => {
  expect(formatDayNumber('2027-01-05')).toBe('Tue 5');
});
