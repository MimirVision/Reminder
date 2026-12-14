// The register against the recurring work: Enhetsregisteret says whether a client is in Merverdiavgiftsregisteret and
// how many employees it has, and the client's schedules say what Ledger expects to be done. When they disagree,
// Ledger suggests a fix (add a VAT schedule, end one, add an a-melding schedule). Nothing changes until you press it.

import type { DueRule, ChecklistItem, Schedule } from './types';
import type { ISODate } from './dates';
import type { RegistryInfo } from './brreg';
import type { NewSchedule } from '../data/repo';
import { periodContaining, recurrenceOf } from './recurrence';

export type WorkKind = 'add-vat' | 'end-vat' | 'add-payroll';

export interface WorkSuggestion {
  kind: WorkKind;
  /** One sentence: what the register says and what the schedules say. */
  text: string;
  /** The button. */
  action: string;
  /** For end-vat: the schedules that would end. */
  schedules: Pick<Schedule, 'id' | 'title'>[];
}

const running = (s: Pick<Schedule, 'status'>) => s.status !== 'ended';
const VAT_TITLE = /\b(mva|vat|merverdiavgift)/i;
// "MVA-melding" ends in "a-melding": the a-melding has to start a word.
const PAYROLL_TITLE = /\ba-?melding|lønn|payroll|salary|salaries/i;

/** A schedule for VAT work: by its type, or by its title when it was filed under another type. */
export const isVatSchedule = (s: Pick<Schedule, 'taskType' | 'title'>) => s.taskType === 'vat' || VAT_TITLE.test(s.title);
/** A schedule for payroll or the a-melding. */
export const isPayrollSchedule = (s: Pick<Schedule, 'taskType' | 'title'>) => s.taskType === 'payroll' || PAYROLL_TITLE.test(s.title);

/** What doesn't match between the register's facts and a client's schedules, less what was dismissed for the client. */
export function workSuggestions(info: RegistryInfo | null, schedules: Pick<Schedule, 'id' | 'title' | 'taskType' | 'status'>[]): WorkSuggestion[] {
  if (!info || info.bankrupt) return [];
  const live = schedules.filter(running);
  const vat = live.filter(isVatSchedule);
  const out: WorkSuggestion[] = [];
  if (info.vat && !vat.length) {
    out.push({ kind: 'add-vat', text: 'Registered for VAT, but no VAT return is scheduled.', action: 'Add MVA-melding', schedules: [] });
  }
  if (!info.vat && vat.length) {
    const names = vat.map((s) => `“${s.title}”`).join(', ');
    out.push({
      kind: 'end-vat', text: `Not in Merverdiavgiftsregisteret, but ${names} still ${vat.length === 1 ? 'runs' : 'run'}.`,
      action: vat.length === 1 ? 'End it today' : `End ${vat.length} today`, schedules: vat.map(({ id, title }) => ({ id, title })),
    });
  }
  if ((info.employees ?? 0) > 0 && !live.some(isPayrollSchedule)) {
    const n = info.employees!;
    out.push({ kind: 'add-payroll', text: `${n} employee${n === 1 ? '' : 's'} registered, but no a-melding is scheduled.`, action: 'Add A-melding', schedules: [] });
  }
  return out.filter((s) => !info.dismissed?.includes(s.kind));
}

/** The facts with a suggestion marked not needed. */
export const dismiss = (info: RegistryInfo, kind: WorkKind): RegistryInfo => ({ ...info, dismissed: [...new Set([...(info.dismissed ?? []), kind])] });

/** MVA-melding: two-monthly terms from January, due the 10th of the second month after the term. */
export const VAT_RULE: DueRule = { kind: 'month_offset', from: 'end', months: 2, day: 10, adjust: 'next_business_day' };
/** A-melding: monthly, due the 5th of the following month. */
export const A_MELDING_RULE: DueRule = { kind: 'month_offset', from: 'end', months: 1, day: 5, adjust: 'next_business_day' };

/** The schedule a suggestion adds, starting with the term or month that contains today. */
export function suggestedSchedule(kind: 'add-vat' | 'add-payroll', clientId: string, today: ISODate, checklist: ChecklistItem[] = []): NewSchedule {
  const vat = kind === 'add-vat';
  const unit = 'month' as const, interval = vat ? 2 : 1, anchorMonth = 1, dueRule = vat ? VAT_RULE : A_MELDING_RULE;
  const { start } = periodContaining(recurrenceOf({ unit, interval, anchorMonth, startDate: '2000-01-01', endDate: null, dueRule }), today);
  return {
    clientId,
    title: vat ? 'MVA-melding' : 'A-melding',
    description: vat
      ? 'Two-monthly VAT return. Due the 10th of the second month after the term, except May–June, which is due 31 August.'
      : 'Monthly a-melding: pay, tax deductions and employer’s contribution. Due the 5th of the following month.',
    taskType: vat ? 'vat' : 'payroll',
    frequency: vat ? 'custom' : 'monthly',
    unit, interval, anchorMonth, dueRule,
    startDate: start, endDate: null, generateFrom: today,
    leadDays: vat ? 25 : 10, reminderDays: 3, autoGenerate: true, defaultPriority: 'high',
    checklist, notifyDays: null,
  };
}
