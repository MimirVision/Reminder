import { describe, expect, it } from 'vitest';
import type { RegistryInfo } from './brreg';
import { dueDateFor, periodContaining, recurrenceOf } from './recurrence';
import { dismiss, isPayrollSchedule, isVatSchedule, suggestedSchedule, workSuggestions } from './registryWork';
import type { Schedule } from './types';

// Fictional facts, in the shape Ledger keeps.
const info = (over: Partial<RegistryInfo> = {}): RegistryInfo => ({
  fetchedOn: '2026-12-14', name: 'NORDVIK SNEKKERI AS', form: 'AS', formLabel: 'Aksjeselskap', vat: true, employees: 4, industry: '',
  founded: null, lastAccounts: 2025, bankrupt: false, dissolving: false, manager: null, chair: null, auditor: null, accountant: null, ...over,
});
type S = Pick<Schedule, 'id' | 'title' | 'taskType' | 'status'>;
const vat: S = { id: 'v', title: 'VAT return', taskType: 'vat', status: 'active' };
const pay: S = { id: 'p', title: 'Payroll reporting (a-melding)', taskType: 'payroll', status: 'active' };

describe('workSuggestions', () => {
  it('suggests nothing when the schedules match the register', () => {
    expect(workSuggestions(info(), [vat, pay])).toEqual([]);
    expect(workSuggestions(info({ vat: false, employees: null }), [])).toEqual([]);
  });

  it('suggests adding VAT and a-melding schedules that are missing', () => {
    const s = workSuggestions(info(), []);
    expect(s.map((x) => x.kind)).toEqual(['add-vat', 'add-payroll']);
    expect(s[1].text).toBe('4 employees registered, but no a-melding is scheduled.');
  });

  it('suggests ending VAT schedules when the client is out of the VAT register', () => {
    const s = workSuggestions(info({ vat: false }), [vat, { ...vat, id: 'v2', title: 'MVA kompensasjon', taskType: 'other' }, pay]);
    expect(s).toHaveLength(1);
    expect(s[0].kind).toBe('end-vat');
    expect(s[0].schedules.map((x) => x.id)).toEqual(['v', 'v2']);
    expect(s[0].action).toBe('End 2 today');
  });

  it('ignores ended schedules and counts paused ones', () => {
    expect(workSuggestions(info(), [{ ...vat, status: 'ended' }, pay]).map((x) => x.kind)).toEqual(['add-vat']);
    expect(workSuggestions(info(), [{ ...vat, status: 'paused' }, pay])).toEqual([]);
    expect(workSuggestions(info({ vat: false, employees: null }), [{ ...vat, status: 'ended' }])).toEqual([]);
  });

  it('recognises schedules by title when filed under another type', () => {
    expect(isVatSchedule({ taskType: 'reporting', title: 'MVA-melding' })).toBe(true);
    expect(isVatSchedule({ taskType: 'bookkeeping', title: 'Monthly bookkeeping' })).toBe(false);
    expect(isPayrollSchedule({ taskType: 'reporting', title: 'A-melding' })).toBe(true);
    expect(isPayrollSchedule({ taskType: 'reporting', title: 'Lønnskjøring' })).toBe(true);
    expect(isPayrollSchedule({ taskType: 'vat', title: 'MVA-melding' })).toBe(false);
    expect(isVatSchedule({ taskType: 'follow_up', title: 'Check private use of the car' })).toBe(false);
  });

  it('says nothing for a bankrupt company or with no facts', () => {
    expect(workSuggestions(info({ bankrupt: true }), [])).toEqual([]);
    expect(workSuggestions(null, [])).toEqual([]);
  });

  it('leaves out suggestions dismissed on the client’s facts', () => {
    const d = dismiss(info(), 'add-vat');
    expect(d.dismissed).toEqual(['add-vat']);
    expect(workSuggestions(d, []).map((x) => x.kind)).toEqual(['add-payroll']);
    expect(dismiss(d, 'add-vat').dismissed).toEqual(['add-vat']);
  });
});

describe('suggestedSchedule', () => {
  it('adds MVA-melding in two-month terms from the term that contains today', () => {
    const s = suggestedSchedule('add-vat', 'c', '2026-12-14');
    expect(s).toMatchObject({ title: 'MVA-melding', taskType: 'vat', unit: 'month', interval: 2, anchorMonth: 1, startDate: '2026-11-01', generateFrom: '2026-12-14', endDate: null });
    const r = recurrenceOf(s);
    const term = periodContaining(r, '2026-12-14');
    expect(term).toEqual({ start: '2026-11-01', end: '2026-12-31' });
    // November–December is due 10 February; January–February 10 April, a Saturday in 2027, so Monday the 12th.
    expect(dueDateFor(s.dueRule, term.start, term.end)).toBe('2027-02-10');
    expect(dueDateFor(s.dueRule, '2027-01-01', '2027-02-28')).toBe('2027-04-12');
    expect(suggestedSchedule('add-vat', 'c', '2027-01-03').startDate).toBe('2027-01-01');
  });

  it('adds a monthly a-melding due the 5th of the next month', () => {
    const s = suggestedSchedule('add-payroll', 'c', '2026-12-14');
    expect(s).toMatchObject({ title: 'A-melding', taskType: 'payroll', frequency: 'monthly', interval: 1, startDate: '2026-12-01' });
    expect(dueDateFor(s.dueRule, '2026-12-01', '2026-12-31')).toBe('2027-01-05');
  });
});
