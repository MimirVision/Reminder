import { describe, expect, it } from 'vitest';
import type { Occurrence } from './types';
import { followUpTitle, newDoc, type DocItem } from './yearEndDocs';
import {
  autoPlan, boardColumn, checklistFor, hoursLeft, stepsBefore, classifyTitle, deadlineSummary, defaultHours, dueFor, focusItems, guessProfile, MILESTONE, MILESTONES,
  milestonesFor, milestoneViews, missingTasks, newYearEnd, onDay, progressOf, readSeasonSettings, readYearEnd, riskOf,
  readyQueue, seasonFor, seasonTasks, strayTasks, weekCapacity, weekLoad, type SeasonClient, type YearEndData, type YearEndProfile,
} from './yearEnd';

const AS: YearEndProfile = { form: 'AS', audited: false, employees: false, vat: true, inventory: false, projects: false, car: false };
const ENK: YearEndProfile = { ...AS, form: 'ENK' };

function task(p: Partial<Occurrence> & { title: string }): Occurrence {
  return {
    id: p.title, workspaceId: 'w', clientId: 'c1', scheduleId: null, description: '', taskType: 'other', periodKey: null,
    periodStart: null, periodEnd: null, dueDate: '2027-05-31', scheduledDueDate: null, status: 'todo', priority: 'normal', tags: [],
    completedAt: null, checklist: [], waitingSince: null, createdAt: '', updatedAt: '', ...p,
  };
}

const data = (patch: Partial<YearEndData> = {}, profile = AS): YearEndData => ({ ...newYearEnd(profile), ...patch });
const views = (d: YearEndData, today: string, tasks: Occurrence[] = [], docs: DocItem[] = []) =>
  milestoneViews({ year: 2026, today, data: d, tasks: seasonTasks('c1', 2026, tasks), docs });
const doc = (id: string, p: Partial<DocItem> = {}): DocItem => ({ ...newDoc(id, { text: id, account: null, group: 'Annet', from: 'client' }), ...p });

describe('seasons and deadlines', () => {
  it('works on last year until September', () => {
    expect(seasonFor('2026-12-11')).toBe(2026);
    expect(seasonFor('2027-03-01')).toBe(2026);
    expect(seasonFor('2026-08-31')).toBe(2025);
    expect(seasonFor('2026-09-01')).toBe(2026);
  });

  it('moves the authorities’ deadlines past weekends, but not the others', () => {
    // 31 January 2027 is a Sunday: the aksjonærregisteroppgave moves to Monday, the sammenstillingsoppgave does not.
    expect(dueFor(MILESTONE.shareholders, 2026, AS)).toEqual({ date: '2027-02-01', original: '2027-01-31', moved: true, overridden: false });
    expect(dueFor(MILESTONE.payroll, 2026, AS).date).toBe('2027-01-31');
    expect(dueFor(MILESTONE.taxReturn, 2026, AS)).toMatchObject({ date: '2027-05-31', moved: false });
    expect(dueFor(MILESTONE.approved, 2026, AS).date).toBe('2027-06-30');
    // 31 July 2027 is a Saturday.
    expect(dueFor(MILESTONE.filed, 2026, AS)).toMatchObject({ date: '2027-08-02', moved: true });
    // 31 May 2025 was a Saturday.
    expect(dueFor(MILESTONE.taxReturn, 2024, AS).date).toBe('2025-06-02');
  });

  it('uses earlier targets for audited clients, your own targets, and a date set by hand', () => {
    expect(dueFor(MILESTONE.closing, 2026, AS).date).toBe('2027-04-15');
    expect(dueFor(MILESTONE.closing, 2026, { ...AS, audited: true }).date).toBe('2027-03-15');
    expect(dueFor(MILESTONE.closing, 2026, AS, { targets: { closing: '03-01' } }).date).toBe('2027-03-01');
    // Targets never replace a statutory deadline.
    expect(dueFor(MILESTONE.taxReturn, 2026, AS, { targets: { taxReturn: '04-01' } }).date).toBe('2027-05-31');
    expect(dueFor(MILESTONE.taxReturn, 2026, AS, { override: '2027-05-20' })).toMatchObject({ date: '2027-05-20', overridden: true });
  });

  it('reads a month and day that doesn’t exist as the month’s last day', () => {
    expect(onDay(2027, '02-29')).toBe('2027-02-28');
    expect(onDay(2028, '02-29')).toBe('2028-02-29');
    expect(onDay(2027, '04-31')).toBe('2027-04-30');
  });

  it('reads season settings defensively', () => {
    expect(readSeasonSettings(undefined)).toEqual({ capacity: 20, earliest: '01-15', targets: {}, docsDays: 14, followUp: true, docsPrompt: '' });
    expect(readSeasonSettings({ capacity: 12, earliest: '02-01', targets: { closing: '03-10', taxReturn: '04-01', accounts: '13-01' }, docsDays: 21, followUp: false }))
      .toEqual({ capacity: 12, earliest: '02-01', targets: { closing: '03-10' }, docsDays: 21, followUp: false, docsPrompt: '' });
    expect(readSeasonSettings({ docsPrompt: '  Lag en liste for {år}  ' }).docsPrompt).toBe('Lag en liste for {år}');
    expect(readSeasonSettings({ docsPrompt: 42 }).docsPrompt).toBe('');
    expect(readSeasonSettings({ docsPrompt: 'x'.repeat(5000) }).docsPrompt).toHaveLength(3000);
    expect(readSeasonSettings({ capacity: 0 }).capacity).toBe(20);
    expect(readSeasonSettings({ docsDays: 0 }).docsDays).toBe(14);
    expect(readSeasonSettings({ docsDays: 2.5 }).docsDays).toBe(14);
  });
});

describe('profiles', () => {
  it('applies only the steps a company form has', () => {
    expect(milestonesFor(AS).map((m) => m.key)).toEqual(['docs', 'shareholders', 'closing', 'accounts', 'taxReturn', 'approved', 'filed', 'assessment']);
    expect(milestonesFor(ENK).map((m) => m.key)).toEqual(['docs', 'closing', 'accounts', 'taxReturn', 'assessment']);
    expect(milestonesFor({ ...AS, form: 'SA', audited: true, employees: true }).map((m) => m.key))
      .toEqual(['docs', 'payroll', 'closing', 'accounts', 'auditor', 'taxReturn', 'approved', 'filed', 'assessment']);
    expect(MILESTONE.taxReturn.label({ ...AS, form: 'ANS' })).toBe('Selskapsmelding levert');
    expect(MILESTONE.accounts.label(ENK)).toBe('Næringsspesifikasjon utarbeidet');
  });

  it('guesses the form from the name and the rest from tasks and notes', () => {
    const occ = [task({ title: 'Lønnskjøring', taskType: 'payroll' }), task({ title: 'MVA-melding', taskType: 'vat' })];
    expect(guessProfile({ id: 'c1', name: 'Fjordlys Bakeri AS', notes: 'Varelager i butikken. Revisjonspliktig.' }, occ, []))
      .toEqual({ form: 'AS', audited: true, employees: true, vat: true, inventory: true, projects: false, car: false });
    expect(guessProfile({ id: 'c2', name: 'Lysaker Design ENK', notes: 'Ikke revisjonspliktig' }, occ, []))
      .toEqual({ form: 'ENK', audited: false, employees: false, vat: false, inventory: false, projects: false, car: false });
    expect(guessProfile({ id: 'c3', name: 'Hagen & Lie Advokater DA', notes: '' }, [], []).form).toBe('ANS');
    expect(guessProfile({ id: 'c4', name: 'Furulund Barnehage SA', notes: '' }, [], []).form).toBe('SA');
  });

  it('estimates hours from the profile', () => {
    expect(defaultHours(AS)).toBe(10);
    expect(defaultHours(ENK)).toBe(5);
    expect(defaultHours({ ...AS, audited: true, inventory: true, employees: true, projects: true })).toBe(21);
  });

  it('shows the checklist items that apply', () => {
    const ids = (p: YearEndProfile) => checklistFor(data({}, p)).map((c) => c.id);
    expect(ids(AS)).toContain('entries-dividend');
    expect(ids(AS)).not.toContain('books-payroll');
    expect(ids(ENK)).not.toContain('entries-tax');
    expect(ids(ENK)).toContain('entries-private');
    expect(ids({ ...AS, employees: true })).toContain('books-payroll');
  });
});

describe('linking tasks to steps', () => {
  it('reads Norwegian and English titles', () => {
    const cases: [string, string | null][] = [
      ['Skattemelding', 'taxReturn'],
      ['Skattemelding for formues- og inntektsskatt - aksjeselskap mv.', 'taxReturn'],
      ['Selskapsmelding', 'taxReturn'],
      ['Tax return', 'taxReturn'],
      ['Skattemelding for merverdiavgift', null],
      ['MVA-melding 6. termin', null],
      ['Aksjonærregisteroppgave', 'shareholders'],
      ['Shareholder register statement', 'shareholders'],
      ['Årsregnskap', 'accounts'],
      ['Annual accounts', 'accounts'],
      ['Årsoppgjør', 'accounts'],
      ['Årsregnskap sendt til Regnskapsregisteret', 'filed'],
      ['Årsregnskapet levert i Altinn', 'filed'],
      ['Godkjenning av årsregnskap', 'approved'],
      ['Generalforsamling', 'approved'],
      ['Årsmøte', 'approved'],
      ['Sendt til revisor', 'auditor'],
      ['Sammenstillingsoppgaver', 'payroll'],
      ['Skatteoppgjør kontrollert', 'assessment'],
      ['Årsavslutning', 'closing'],
      ['Lønnskjøring', null],
      ['A-melding', null],
      ['Periode lukket', null],
      ['Year-end planning call', null],
      ['Plan year-end inventory count', null],
      ['Planlegge årsoppgjør', null],
      ['Årsoppgjørsmøte', null],
    ];
    for (const [title, key] of cases) expect([title, classifyTitle(title)]).toEqual([title, key]);
  });

  it('gives every step a task title that links back to it', () => {
    const profiles: YearEndProfile[] = [AS, ENK, { ...AS, form: 'ANS' }, { ...AS, form: 'SA' }];
    for (const p of profiles) {
      for (const m of milestonesFor(p)) if (m.key !== 'docs') expect([m.key, classifyTitle(m.taskTitle(p, 2026))]).toEqual([m.key, m.key]);
    }
  });

  it('takes the season’s tasks: the period ending 31 December, or due in the season', () => {
    const occ = [
      task({ title: 'Skattemelding', periodStart: '2026-01-01', periodEnd: '2026-12-31' }),
      task({ title: 'Skattemelding (fjoråret)', periodStart: '2025-01-01', periodEnd: '2025-12-31' }),
      task({ title: 'Aksjonærregisteroppgave', dueDate: '2027-01-31' }),
      task({ title: 'Aksjonærregisteroppgave', id: 'old', dueDate: '2026-01-31' }),
      task({ title: 'Årsregnskap', status: 'cancelled' }),
      task({ title: 'Årsregnskap', clientId: 'c2' }),
      task({ title: 'Lønnskjøring', periodStart: '2026-12-01', periodEnd: '2026-12-31' }),
    ];
    const got = seasonTasks('c1', 2026, occ);
    expect([...got.keys()]).toEqual(['taxReturn', 'shareholders']);
    expect(got.get('taxReturn')!.map((o) => o.title)).toEqual(['Skattemelding']);
    expect(got.get('shareholders')!.map((o) => o.dueDate)).toEqual(['2027-01-31']);
  });
});

describe('where each step stands', () => {
  it('starts with every step to do, and nothing overdue in December', () => {
    const v = views(data(), '2026-12-11');
    expect(v.every((x) => x.state === 'todo' && x.source === 'none' && !x.overdue)).toBe(true);
    expect(v.find((x) => x.key === 'shareholders')!.daysLeft).toBe(52);
    expect(progressOf(v)).toEqual({ done: 0, total: 8, ratio: 0 });
  });

  it('follows the tasks: all done is done, any started is doing', () => {
    const occ = [
      task({ title: 'Skattemelding', status: 'done', completedAt: '2027-05-12T10:00:00.000Z', periodEnd: '2026-12-31', periodStart: '2026-01-01' }),
      task({ title: 'Aksjonærregisteroppgave', status: 'in_progress', dueDate: '2027-01-31' }),
    ];
    const v = views(data(), '2027-06-01', occ);
    expect(v.find((x) => x.key === 'taxReturn')).toMatchObject({ state: 'done', source: 'tasks', doneOn: '2027-05-12', overdue: false });
    expect(v.find((x) => x.key === 'shareholders')).toMatchObject({ state: 'doing', overdue: true });
  });

  it('lets a state set by hand win', () => {
    const d = data({ milestones: { taxReturn: { state: 'done', on: '2027-04-30' }, approved: { state: 'na' } } });
    const v = views(d, '2027-06-01', [task({ title: 'Skattemelding', dueDate: '2027-05-31' })]);
    expect(v.find((x) => x.key === 'taxReturn')).toMatchObject({ state: 'done', source: 'manual', doneOn: '2027-04-30' });
    expect(v.find((x) => x.key === 'approved')).toMatchObject({ state: 'na', overdue: false });
  });

  it('takes the register’s word that the accounts were filed, unless set by hand to done or N/A', () => {
    const filed = (d: YearEndData, filedYear: number | null) =>
      milestoneViews({ year: 2026, today: '2027-08-15', data: d, tasks: new Map(), docs: [], filedYear }).find((x) => x.key === 'filed')!;
    expect(filed(data(), 2026)).toMatchObject({ state: 'done', source: 'registry', overdue: false });
    expect(filed(data(), 2025)).toMatchObject({ state: 'todo', overdue: true });
    expect(filed(data({ milestones: { filed: { state: 'doing' } } }), 2026)).toMatchObject({ state: 'done', source: 'registry' });
    expect(filed(data({ milestones: { filed: { state: 'done', on: '2027-07-01' } } }), 2026)).toMatchObject({ source: 'manual', doneOn: '2027-07-01' });
    expect(filed(data({ milestones: { filed: { state: 'na' } } }), 2026)).toMatchObject({ state: 'na', source: 'manual' });
  });

  it('places a client on the board by its next step, and knows what moving it right marks done', () => {
    const d = data({ milestones: { docs: { state: 'done' } } });
    const v = views(d, '2027-01-10');
    expect(boardColumn(v)).toBe('shareholders');
    expect(stepsBefore(v, 'accounts')).toEqual(['shareholders', 'closing']);
    expect(stepsBefore(v, 'docs')).toEqual([]);
    // Dropped on Ferdig: every step still open.
    expect(stepsBefore(v, 'done')).toEqual(v.filter((x) => x.state !== 'done' && x.state !== 'na').map((x) => x.key));
    expect(stepsBefore(v, 'done')).not.toContain('docs');
    const all = views(data({ milestones: Object.fromEntries(MILESTONES.map((m) => [m.key, { state: 'done' }])) }), '2027-01-10');
    expect(boardColumn(all)).toBe('done');
    expect(hoursLeft(d, v)).toBeGreaterThan(0);
    expect(hoursLeft(d, all)).toBe(0);
  });

  it('follows the documents and the checklist', () => {
    // A list not asked for yet is still to do; asked for, in progress; all in, done.
    expect(views(data(), '2027-01-10', [], [doc('d1'), doc('d2')]).find((x) => x.key === 'docs')).toMatchObject({ state: 'todo', source: 'documents' });
    const docs = [doc('d1', { done: true, doneOn: '2026-12-20', requestedOn: '2026-12-01' }), doc('d2', { requestedOn: '2026-12-01' }), doc('mine', { from: 'me' })];
    let v = views(data(), '2027-01-10', [], docs);
    expect(v.find((x) => x.key === 'docs')).toMatchObject({ state: 'doing', source: 'documents' });
    // Your own part doesn't hold up the client's.
    v = views(data(), '2027-01-10', [], docs.map((d) => (d.from === 'client' ? { ...d, done: true, doneOn: d.doneOn ?? '2027-01-05' } : d)));
    expect(v.find((x) => x.key === 'docs')).toMatchObject({ state: 'done', doneOn: '2027-01-05' });
    // Not applicable doesn't count.
    v = views(data(), '2027-01-10', [], [docs[0], { ...docs[1], na: true }]);
    expect(v.find((x) => x.key === 'docs')).toMatchObject({ state: 'done', doneOn: '2026-12-20' });

    const rows = checklistFor(data()).filter((c) => c.phase === 'books' || c.phase === 'entries');
    const half = Object.fromEntries(rows.slice(0, 2).map((r) => [r.id, { done: true, on: '2027-02-01' }]));
    expect(views(data({ checklist: half }), '2027-02-02').find((x) => x.key === 'closing')).toMatchObject({ state: 'doing', source: 'checklist' });
    const all = Object.fromEntries(rows.map((r, i) => [r.id, i === 0 ? { na: true } : { done: true, on: '2027-02-0' + (i % 9 + 1) }]));
    expect(views(data({ checklist: all }), '2027-02-10').find((x) => x.key === 'closing')).toMatchObject({ state: 'done', doneOn: '2027-02-09' });
  });

  it('has the closing in progress once started from the queue, until the checklist is done; tasks and a hand still win', () => {
    const closing = (d: YearEndData, tasks: Occurrence[] = []) => views(d, '2027-02-02', tasks).find((x) => x.key === 'closing');
    expect(closing(data({ startedOn: '2027-02-01' }))).toMatchObject({ state: 'doing', source: 'started' });
    const rows = checklistFor(data()).filter((c) => c.phase === 'books' || c.phase === 'entries');
    const all = Object.fromEntries(rows.map((r) => [r.id, { done: true, on: '2027-02-20' }]));
    expect(closing(data({ startedOn: '2027-02-01', checklist: all }))).toMatchObject({ state: 'done', source: 'checklist' });
    expect(closing(data({ startedOn: '2027-02-01' }), [task({ title: 'Årsavslutning 2026', dueDate: '2027-04-15' })])).toMatchObject({ state: 'todo', source: 'tasks' });
    expect(closing(data({ startedOn: '2027-02-01', milestones: { closing: { state: 'todo' } } }))).toMatchObject({ state: 'todo', source: 'manual' });
    expect(readYearEnd({ startedOn: 'soon' }, AS).startedOn).toBeNull();
  });

  it('rates the risk', () => {
    const d = data();
    expect(riskOf(views(d, '2026-12-11'), d, [], '2026-12-11').level).toBe('ok');
    // Three weeks before the aksjonærregisteroppgave.
    expect(riskOf(views(d, '2027-01-15'), d, [], '2027-01-15')).toEqual({ level: 'watch', reasons: [{ kind: 'soon', key: 'shareholders', days: 17 }] });
    // Past it.
    expect(riskOf(views(d, '2027-02-03'), d, [], '2027-02-03').level).toBe('late');
    // Only your own target has passed.
    const done = data({ milestones: { shareholders: { state: 'done' } } });
    expect(riskOf(views(done, '2027-02-03'), done, [], '2027-02-03').reasons).toEqual([{ kind: 'overdue', key: 'docs', days: 3 }]);
    expect(riskOf(views(done, '2027-02-03'), done, [], '2027-02-03').level).toBe('watch');
    // Documents awaited three weeks.
    const docs = [doc('d1', { requestedOn: '2026-12-01', remindedOn: '2026-12-15' })];
    const waiting = data();
    expect(riskOf(views(waiting, '2026-12-22', [], docs), waiting, docs, '2026-12-22').reasons).toEqual([{ kind: 'docs', days: 21 }]);
    // Planned to finish after the target for closing (15 April 2027, a Thursday).
    const lateplan = data({ plannedWeek: '2027-04-12', planWeeks: 1 });
    expect(riskOf(views(lateplan, '2026-12-11'), lateplan, [], '2026-12-11').reasons).toEqual([{ kind: 'plan', days: 1 }]);
  });
});

describe('the season', () => {
  const season = (today: string, list: [string, YearEndData][], tasks: Occurrence[] = []): SeasonClient[] =>
    list.map(([id, d]) => ({ clientId: id, data: d, docs: d.docs, views: milestoneViews({ year: 2026, today, data: d, tasks: seasonTasks(id, 2026, tasks), docs: d.docs }) }));

  it('sums each step across the clients', () => {
    const s = season('2027-02-03', [['a', data()], ['b', data({ milestones: { shareholders: { state: 'done' } } })], ['c', data({}, ENK)]]);
    const sum = deadlineSummary(s);
    expect(sum.map((x) => x.key)).toEqual(['docs', 'shareholders', 'closing', 'accounts', 'taxReturn', 'approved', 'filed', 'assessment']);
    expect(sum.find((x) => x.key === 'shareholders')).toMatchObject({ date: '2027-02-01', moved: true, total: 2, done: 1, overdue: 1, open: [{ clientId: 'a', due: '2027-02-01' }] });
    expect(sum.find((x) => x.key === 'taxReturn')).toMatchObject({ total: 3, done: 0 });
  });

  it('puts what needs you first: overdue deadlines, then what’s near, gathered where it can be', () => {
    const december = focusItems(season('2026-12-11', [['a', data()], ['b', data()]]), 2026, '2026-12-11');
    expect(december.map((f) => [f.kind, f.clientIds])).toEqual([['request', ['a', 'b']], ['plan', ['a', 'b']]]);

    const feb = focusItems(season('2027-02-03', [['a', data({ plannedWeek: '2027-02-01' })], ['b', data({ milestones: { shareholders: { state: 'done' } } })]]), 2026, '2027-02-03');
    expect(feb[0]).toMatchObject({ kind: 'overdue', clientIds: ['a'], key: 'shareholders', days: 2 });
    expect(feb.map((f) => f.kind)).toEqual(['overdue', 'week', 'request', 'plan']);
  });

  it('does not take the documents follow-up task for a step', () => {
    expect(classifyTitle(followUpTitle('Nordvik Snekkeri AS'))).toBeNull();
  });

  it('asks for the documents, then reminds once the deadline has passed', () => {
    const asked = (on: string, o: { reminded?: string; dueBy?: string } = {}) => data({
      docs: [doc('a', { requestedOn: on, remindedOn: o.reminded ?? null }), doc('b', { done: true, requestedOn: on })], docsDueBy: o.dueBy ?? null,
    });
    const kinds = (d: YearEndData, today: string, days?: number) => focusItems(season(today, [['x', d]]), 2026, today, days).filter((f) => f.kind === 'request' || f.kind === 'remind');
    expect(kinds(data({ docs: [doc('a')] }), '2026-12-11')).toMatchObject([{ kind: 'request', clientIds: ['x'] }]);
    // Asked in January without a date: two weeks.
    expect(kinds(asked('2027-01-04'), '2027-01-18')).toEqual([]);
    expect(kinds(asked('2027-01-04'), '2027-01-21')).toMatchObject([{ kind: 'remind', days: 3 }]);
    // Asked in December: two weeks into January, when the documents exist.
    expect(kinds(asked('2026-12-01'), '2026-12-20')).toEqual([]);
    expect(kinds(asked('2026-12-01'), '2027-01-16')).toMatchObject([{ kind: 'remind', days: 1 }]);
    // A reminder starts the clock again; your own number of days counts.
    expect(kinds(asked('2027-01-04', { reminded: '2027-01-20' }), '2027-01-25')).toEqual([]);
    expect(kinds(asked('2027-01-04'), '2027-01-25', 30)).toEqual([]);
    // A date given when asking wins.
    expect(kinds(asked('2027-01-04', { dueBy: '2027-01-08' }), '2027-01-10')).toMatchObject([{ kind: 'remind', days: 2 }]);
    expect(kinds(asked('2027-01-04', { dueBy: '2027-02-01' }), '2027-01-25')).toEqual([]);
  });

  it('queues the clients ready to start: everything in and nothing begun, then nearly ready, most urgent first', () => {
    const inn = (id: string, on: string) => doc(id, { done: true, doneOn: on, requestedOn: '2026-12-01' });
    const out = (id: string) => doc(id, { requestedOn: '2026-12-01' });
    const audited: YearEndProfile = { ...AS, audited: true };
    const q = readyQueue(season('2027-01-20', [
      ['waited', data({ docs: [inn('a', '2027-01-05'), inn('b', '2027-01-08')] })],
      ['audited', data({ docs: [inn('a', '2027-01-15')] }, audited)],
      ['planned', data({ docs: [inn('a', '2027-01-02')], plannedWeek: '2027-02-01' })],
      ['nearly', data({ docs: [inn('a', '2027-01-03'), inn('b', '2027-01-04'), out('c')] })],
      ['too much missing', data({ docs: [inn('a', '2027-01-03'), out('b'), out('c')] })],
      ['started', data({ docs: [inn('a', '2027-01-03')], startedOn: '2027-01-10' })],
      ['accounts begun', data({ docs: [inn('a', '2027-01-03')], milestones: { accounts: { state: 'doing' } } })],
      ['not asked', data({ docs: [doc('a')] })],
      ['no list', data()],
      ['docs by hand', data({ milestones: { docs: { state: 'done', on: '2027-01-12' } } })],
    ]));
    expect(q.map((x) => [x.clientId, x.ready])).toEqual([
      // The audited client's closing is due a month earlier; then the one planned; then who has waited longest.
      ['audited', true], ['planned', true], ['waited', true], ['docs by hand', true],
      ['nearly', false],
    ]);
    expect(q[0]).toMatchObject({ since: '2027-01-15', startBy: '2027-03-08', hours: defaultHours(audited) });
    expect(q[2].since).toBe('2027-01-08');
    expect(q[4].missing.map((d) => d.id)).toEqual(['c']);
  });

  it('asks for a GF date from April', () => {
    const items = focusItems(season('2027-04-06', [['a', data({ milestones: { shareholders: { state: 'done' }, closing: { state: 'done' } } })]]), 2026, '2027-04-06');
    expect(items.some((f) => f.kind === 'gf')).toBe(true);
  });

  it('lists the steps that have no task yet', () => {
    const s = season('2026-12-11', [['a', data()], ['b', data({ milestones: { taxReturn: { state: 'done' } } })]], [task({ title: 'Skattemelding', clientId: 'a' })]);
    const got = missingTasks(s.map((c) => ({ ...c, year: 2026, profile: c.data.profile })), ['taxReturn', 'shareholders', 'docs']);
    expect(got).toEqual([
      { clientId: 'a', key: 'shareholders', title: 'Aksjonærregisteroppgave 2026', taskType: 'reporting', dueDate: '2027-02-01' },
      { clientId: 'b', key: 'shareholders', title: 'Aksjonærregisteroppgave 2026', taskType: 'reporting', dueDate: '2027-02-01' },
    ]);
  });
});

describe('planning', () => {
  it('has less room in Easter week', () => {
    // Easter 2027: 28 March. Maundy Thursday and Good Friday fall in the week of 22 March, Easter Monday in the next.
    expect(weekCapacity('2027-03-22', 20, 'NO')).toBe(12);
    expect(weekCapacity('2027-03-29', 20, 'NO')).toBe(16);
    expect(weekCapacity('2027-03-22', 20, 'none')).toBe(20);
  });

  it('fills weeks earliest deadline first, within capacity', () => {
    const plan = autoPlan([
      { clientId: 'late', hours: 10, earliest: '2027-01-15', latest: '2027-04-15' },
      { clientId: 'audited', hours: 10, earliest: '2027-01-15', latest: '2027-03-15' },
      { clientId: 'big', hours: 30, earliest: '2027-01-15', latest: '2027-04-15' },
    ], { capacity: 20, cal: 'NO' });
    expect(plan).toEqual([
      { clientId: 'audited', week: '2027-01-11', weeks: 1, late: false, overbooked: false },
      { clientId: 'big', week: '2027-01-18', weeks: 2, late: false, overbooked: false },
      { clientId: 'late', week: '2027-01-11', weeks: 1, late: false, overbooked: false },
    ]);
  });

  it('works around weeks already planned', () => {
    const plan = autoPlan([{ clientId: 'a', hours: 10, earliest: '2027-01-15', latest: '2027-04-15' }],
      { capacity: 20, cal: 'NO', fixed: [{ week: '2027-01-11', weeks: 1, hours: 15 }] });
    expect(plan[0].week).toBe('2027-01-18');
  });

  it('marks what doesn’t fit', () => {
    const plan = autoPlan([
      { clientId: 'a', hours: 10, earliest: '2027-03-01', latest: '2027-03-05' },
      { clientId: 'b', hours: 10, earliest: '2027-03-01', latest: '2027-03-05' },
      { clientId: 'c', hours: 5, earliest: '2027-05-01', latest: '2027-04-15' },
    ], { capacity: 10, cal: 'NO' });
    expect(plan.find((p) => p.clientId === 'b')).toMatchObject({ week: '2027-03-01', overbooked: true, late: false });
    expect(plan.find((p) => p.clientId === 'c')).toMatchObject({ week: '2027-04-26', late: true });
  });

  it('adds up the load per week', () => {
    const load = weekLoad([{ week: '2027-01-11', weeks: 2, hours: 30 }, { week: '2027-01-18', weeks: 1, hours: 5 }, { week: null, weeks: 1, hours: 8 }]);
    expect([...load]).toEqual([['2027-01-11', 15], ['2027-01-18', 20]]);
  });
});

describe('stored seasons', () => {
  it('reads garbage as a fresh season', () => {
    const d = readYearEnd({ inScope: 'yes', estHours: 'x', planWeeks: 99, plannedWeek: '2027-01-13', milestones: { taxReturn: { state: 'nope', on: '2027-13-01' }, bogus: {} }, custom: [{ id: 'x', text: '  ' }, { id: 'y', text: 'Ring banken', phase: 'nope' }], docIds: ['a', 'a', 3] }, AS);
    expect(d.inScope).toBe(true);
    expect(d.estHours).toBeNull();
    expect(d.planWeeks).toBe(1);
    expect(d.plannedWeek).toBe('2027-01-11');
    expect(d.milestones).toEqual({ taxReturn: {} });
    expect(d.custom).toEqual([{ id: 'y', text: 'Ring banken', phase: 'report', done: false, on: null }]);
    expect(d.docIds).toEqual(['a']);
    expect(d.profile).toEqual(AS);
  });

  it('carries the profile, hours and chair to a new season', () => {
    const prev = readYearEnd({ profile: { ...AS, audited: true }, estHours: 18, notes: 'Old', nextYear: 'Husk varetelling', gf: { chair: 'Kari Nordmann' }, milestones: { taxReturn: { state: 'done' } } }, AS);
    const next = newYearEnd(ENK, prev);
    expect(next.profile.audited).toBe(true);
    expect(next.estHours).toBe(18);
    expect(next.gf.chair).toBe('Kari Nordmann');
    expect(next.notes).toBe('');
    expect(next.milestones).toEqual({});
    expect(newYearEnd(ENK).estHours).toBe(5);
    expect(newYearEnd(AS, null, 'Per Fjell').gf.chair).toBe('Per Fjell');
    expect(newYearEnd(AS, prev, 'Per Fjell').gf.chair).toBe('Kari Nordmann');
  });

  it('keeps every step’s definitions consistent', () => {
    expect(new Set(MILESTONES.map((m) => m.key)).size).toBe(MILESTONES.length);
    expect(MILESTONES.every((m) => /^\d\d-\d\d$/.test(m.md(AS)))).toBe(true);
  });
});

describe('tasks for steps that no longer apply', () => {
  const tasks = [
    task({ title: 'Sammenstillingsoppgaver 2026', dueDate: '2027-01-31' }),
    task({ title: 'Lønnsavstemming 2026', dueDate: '2027-01-20', status: 'done' }),
    task({ title: 'Årsregnskap 2026 sendt til revisor', dueDate: '2027-04-15' }),
    task({ title: 'Skattemelding 2026' }),
  ];
  const map = seasonTasks('c1', 2026, tasks);
  const keys = (d: YearEndData) => strayTasks(d, map).map((s) => `${s.key}:${s.task.title}`);

  it('finds open tasks for steps the profile leaves out', () => {
    // AS, not audited, no employees: payroll and auditor don't apply. The done payroll task is left alone.
    expect(keys(data())).toEqual(['payroll:Sammenstillingsoppgaver 2026', 'auditor:Årsregnskap 2026 sendt til revisor']);
    expect(keys(data({}, { ...AS, employees: true, audited: true }))).toEqual([]);
  });

  it('counts steps marked not applicable, and leaves out the tasks you kept', () => {
    const d = data({ milestones: { taxReturn: { state: 'na' } } }, { ...AS, employees: true, audited: true });
    expect(keys(d)).toEqual(['taxReturn:Skattemelding 2026']);
    expect(keys({ ...data(), keptTasks: ['Sammenstillingsoppgaver 2026'] })).toEqual(['auditor:Årsregnskap 2026 sendt til revisor']);
  });

  it('reads the kept list defensively', () => {
    expect(readYearEnd({ keptTasks: ['a', 'a', 3, 'b'] }, AS).keptTasks).toEqual(['a', 'b']);
    expect(readYearEnd({ keptTasks: 'a' }, AS).keptTasks).toEqual([]);
    expect(newYearEnd(AS).keptTasks).toEqual([]);
  });
});
