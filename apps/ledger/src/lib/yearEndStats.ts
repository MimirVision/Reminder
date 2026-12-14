// Numbers about a year-end season, for its overview and insights: where each step stands across the clients, how fast
// the season is going against last year's, which checklist items are most often left open, and what the coming days
// hold. Pure functions over the season's views, so the screens only draw them.

import { addDays, addMonths, diffDays, minDate, startOfWeek, type ISODate } from './dates';
import {
  checklistFor, defaultHours, isLive, MILESTONES, PHASE_KEYS, type CompanyForm, type MilestoneKey, type MilestoneView, type PhaseKey,
  type YearEndData,
} from './yearEnd';

type Views = { views: MilestoneView[] };

// ── Each step across the clients ────────────────────────────────────────────────

export interface StepProgress { key: MilestoneKey; total: number; done: number; doing: number; overdue: number; todo: number }

/** Each step across the clients it applies to, split by where it stands. Overdue counts before "in progress". */
export function stepProgress(rows: Views[]): StepProgress[] {
  return MILESTONES.flatMap((m) => {
    const vs = rows.flatMap((r) => r.views.filter((v) => v.key === m.key && v.state !== 'na'));
    if (!vs.length) return [];
    const done = vs.filter((v) => v.state === 'done').length;
    const overdue = vs.filter((v) => v.overdue).length;
    const doing = vs.filter((v) => v.state === 'doing' && !v.overdue).length;
    return [{ key: m.key, total: vs.length, done, doing, overdue, todo: vs.length - done - doing - overdue }];
  });
}

// ── Pace: this season against last ──────────────────────────────────────────────

/** When a done step was done: its date, or for one without (set by hand, or seen in the register) its due date; never after `today`. */
export function doneDay(v: MilestoneView, today: ISODate): ISODate {
  return minDate(v.doneOn ?? v.due.date, today);
}

export interface PacePoint { date: ISODate; share: number }
export interface Pace {
  /** This season, week by week up to today. */
  now: PacePoint[];
  /** Last season, moved a year on so it lines up with this one. Empty when there was none. */
  last: PacePoint[];
  /** Share of this season's steps done today. */
  nowShare: number;
  /** Share of last season's steps done by this day last year, or null without a last season. */
  lastShare: number | null;
}

const live = (vs: MilestoneView[]) => vs.filter((v) => v.state !== 'na');

/**
 * The share of the season's steps done by each week from 1 December to 30 November: this season up to today, and last
 * season a year on, so the two can be drawn on one axis.
 */
export function seasonPace(year: number, today: ISODate, now: Views[], last: Views[]): Pace {
  const start = `${year}-12-01`, end = `${year + 1}-11-30`;
  const days = (rows: Views[], at: ISODate) => rows.flatMap((r) => live(r.views).filter((v) => v.state === 'done').map((v) => doneDay(v, at)));
  const nowTotal = now.reduce((n, r) => n + live(r.views).length, 0);
  const lastTotal = last.reduce((n, r) => n + live(r.views).length, 0);
  const nowDays = days(now, today);
  // Last season's steps are all in the past: their dates stand, moved a year on.
  const lastDays = days(last, addMonths(end, -12)).map((d) => addMonths(d, 12));
  const share = (list: ISODate[], total: number, at: ISODate) => (total ? list.filter((d) => d <= at).length / total : 0);
  const weeks: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) weeks.push(d);
  if (weeks.at(-1) !== end) weeks.push(end);
  const until = minDate(today, end);
  const nowPoints = today < start ? [] : [...weeks.filter((d) => d < until), until].map((date) => ({ date, share: share(nowDays, nowTotal, date) }));
  return {
    now: nowPoints,
    last: lastTotal ? weeks.map((date) => ({ date, share: share(lastDays, lastTotal, date) })) : [],
    nowShare: share(nowDays, nowTotal, today),
    lastShare: lastTotal ? share(lastDays, lastTotal, today) : null,
  };
}

export interface StepVsLastYear { key: MilestoneKey; now: { done: number; total: number }; last: { done: number; total: number } | null }

/** For each step: done now, and done by this day last year. */
export function vsLastYear(rows: (Views & { prev: Views | null })[], today: ISODate): StepVsLastYear[] {
  const lastToday = addMonths(today, -12);
  return MILESTONES.flatMap((m) => {
    const now = rows.flatMap((r) => live(r.views).filter((v) => v.key === m.key));
    if (!now.length) return [];
    const last = rows.flatMap((r) => (r.prev ? live(r.prev.views).filter((v) => v.key === m.key) : []));
    return [{
      key: m.key,
      now: { done: now.filter((v) => v.state === 'done').length, total: now.length },
      last: last.length ? { done: last.filter((v) => v.state === 'done' && (v.doneOn ?? v.due.date) <= lastToday).length, total: last.length } : null,
    }];
  });
}

/** How many days before (positive) or after (negative) its due date each done step was finished, on average. */
export function averageMargin(rows: Views[]): Partial<Record<MilestoneKey, number>> {
  const out: Partial<Record<MilestoneKey, number>> = {};
  for (const m of MILESTONES) {
    const margins = rows.flatMap((r) => r.views.filter((v) => v.key === m.key && v.state === 'done' && v.doneOn).map((v) => diffDays(v.due.date, v.doneOn!)));
    if (margins.length) out[m.key] = Math.round(margins.reduce((a, b) => a + b, 0) / margins.length);
  }
  return out;
}

// ── The checklist across clients ────────────────────────────────────────────────

export interface ChecklistCell { done: number; total: number }
export interface ChecklistRowStats { clientId: string; phases: Record<PhaseKey, ChecklistCell>; done: number; total: number }

/** Each client's checklist by phase: ticked and total, leaving out what doesn't apply. */
export function checklistMatrix(rows: { clientId: string; data: YearEndData }[]): ChecklistRowStats[] {
  return rows.map(({ clientId, data }) => {
    const phases = Object.fromEntries(PHASE_KEYS.map((p) => [p, { done: 0, total: 0 }])) as Record<PhaseKey, ChecklistCell>;
    for (const item of checklistFor(data)) {
      if (item.na) continue;
      phases[item.phase].total++;
      if (item.done) phases[item.phase].done++;
    }
    const all = Object.values(phases);
    return { clientId, phases, done: all.reduce((n, c) => n + c.done, 0), total: all.reduce((n, c) => n + c.total, 0) };
  });
}

export interface OpenItem { id: string; text: string; phase: PhaseKey; open: string[]; of: number }

/** The standard checklist items left open by the most clients (those that apply to them), most first. */
export function mostOpen(rows: { clientId: string; data: YearEndData }[], limit = 8): OpenItem[] {
  const items = new Map<string, OpenItem>();
  for (const { clientId, data } of rows) {
    for (const item of checklistFor(data)) {
      if (item.custom || item.na) continue;
      const e = items.get(item.id) ?? { id: item.id, text: item.text, phase: item.phase, open: [], of: 0 };
      e.of++;
      if (!item.done) e.open.push(clientId);
      items.set(item.id, e);
    }
  }
  return [...items.values()].filter((i) => i.open.length).sort((a, b) => b.open.length - a.open.length || PHASE_KEYS.indexOf(a.phase) - PHASE_KEYS.indexOf(b.phase)).slice(0, limit);
}

// ── The coming days ─────────────────────────────────────────────────────────────

export interface Ahead {
  /** Clients whose planned closing weeks include this week, with their hours for it. */
  planned: { clientId: string; hours: number; week: ISODate; weeks: number }[];
  /** Steps due within the window (not overdue), nearest first. */
  due: { clientId: string; key: MilestoneKey; date: ISODate; days: number }[];
}

/** What this week and the next `days` days hold. */
export function weekAhead(rows: { clientId: string; data: YearEndData; views: MilestoneView[] }[], today: ISODate, days = 14): Ahead {
  const week = startOfWeek(today);
  const planned = rows.flatMap(({ clientId, data, views }) => {
    const closing = views.find((v) => v.key === 'closing');
    if (!data.plannedWeek || !closing || !isLive(closing.state)) return [];
    if (data.plannedWeek > week || addDays(data.plannedWeek, 7 * data.planWeeks) <= week) return [];
    const hours = data.estHours ?? defaultHours(data.profile);
    return [{ clientId, hours: Math.round((hours / data.planWeeks) * 10) / 10, week: data.plannedWeek, weeks: data.planWeeks }];
  });
  const due = rows.flatMap(({ clientId, views }) => views
    .filter((v) => isLive(v.state) && !v.overdue && v.daysLeft <= days)
    .map((v) => ({ clientId, key: v.key, date: v.due.date, days: v.daysLeft })))
    .sort((a, b) => a.date.localeCompare(b.date) || MILESTONES.findIndex((m) => m.key === a.key) - MILESTONES.findIndex((m) => m.key === b.key));
  return { planned, due };
}

// ── By company form ─────────────────────────────────────────────────────────────

export interface FormStats { form: CompanyForm; clients: number; done: number; total: number; hours: number }

/** The season by company form: clients, steps done and estimated hours. */
export function byForm(rows: { data: YearEndData; views: MilestoneView[] }[]): FormStats[] {
  const out = new Map<CompanyForm, FormStats>();
  for (const { data, views } of rows) {
    const f = data.profile.form;
    const s = out.get(f) ?? { form: f, clients: 0, done: 0, total: 0, hours: 0 };
    const l = live(views);
    s.clients++; s.done += l.filter((v) => v.state === 'done').length; s.total += l.length;
    s.hours += data.estHours ?? defaultHours(data.profile);
    out.set(f, s);
  }
  return [...out.values()].sort((a, b) => b.clients - a.clients || a.form.localeCompare(b.form));
}
