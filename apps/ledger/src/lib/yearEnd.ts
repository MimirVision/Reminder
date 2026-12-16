// Årsoppgjør: the Norwegian year-end, as a plan. For each client and regnskapsår, Ledger knows which steps apply (an AS
// has an aksjonærregisteroppgave and a generalforsamling, an ENK neither), when each is due (the statutory deadlines,
// moved past weekends and public holidays where the authorities do so, and your own targets), and how far it has
// come: from the tasks you already have (an imported "Skattemelding" counts), from the documents the client has sent,
// from the checklist, or set by hand. It also spreads the season's work over the weeks you have, and says what needs
// you next. Ledger tracks your own work: it is never a filing confirmation. Pure, so every rule is tested.

import { addDays, daysInMonth, diffDays, fromParts, isISODate, localISODate, parts, startOfWeek, type ISODate } from './dates';
import { isHoliday, toBusinessDay, type HolidayCalendar } from './holidays';
import { isOpen, type Client, type Occurrence, type Schedule, type TaskType } from './types';
import { readTb, type TrialBalance } from './trialBalance';
import { carryOver, DOCS_DAYS, docsDue, PROMPT_MAX, docsSummary, fromClient, readDocs, uid, type DocItem } from './yearEndDocs';

// ── Company and profile ─────────────────────────────────────────────────────────

export type CompanyForm = 'AS' | 'ENK' | 'ANS' | 'SA' | 'other';
export const FORMS: { value: CompanyForm; label: string; long: string }[] = [
  { value: 'AS', label: 'AS', long: 'Aksjeselskap' },
  { value: 'ENK', label: 'ENK', long: 'Enkeltpersonforetak' },
  { value: 'ANS', label: 'ANS/DA', long: 'Ansvarlig selskap' },
  { value: 'SA', label: 'SA', long: 'Samvirkeforetak' },
  { value: 'other', label: 'Annet', long: 'Annen organisasjonsform' },
];
export const formLabel = (f: CompanyForm) => FORMS.find((x) => x.value === f)?.label ?? f;

/** What a client is, as far as the year-end is concerned. It decides which steps, checks and documents apply. */
export interface YearEndProfile {
  form: CompanyForm;
  /** Revisjonspliktig: the accounts go to an auditor before they are final. */
  audited: boolean;
  /** Has employees: payroll to reconcile and a sammenstillingsoppgave to give them. */
  employees: boolean;
  vat: boolean;
  inventory: boolean;
  /** Project work: work in progress and unbilled hours at year-end. */
  projects: boolean;
  /** A car in the business: private use to document. */
  car: boolean;
}

export const PROFILE_FLAGS: { key: Exclude<keyof YearEndProfile, 'form'>; label: string; hint: string }[] = [
  { key: 'audited', label: 'Revisjonspliktig', hint: 'Audited: the accounts go to an auditor' },
  { key: 'employees', label: 'Ansatte', hint: 'Employees: payroll and sammenstillingsoppgaver' },
  { key: 'vat', label: 'MVA', hint: 'VAT registered' },
  { key: 'inventory', label: 'Varelager', hint: 'Stock: a count at 31 December' },
  { key: 'projects', label: 'Prosjekter', hint: 'Work in progress at year-end' },
  { key: 'car', label: 'Bil', hint: 'A car in the business' },
];

const has = (re: RegExp, ...texts: string[]) => texts.some((t) => re.test(t));

/**
 * A first guess, from what Ledger already knows: the company form from the name ("… AS", "… ENK"), payroll and VAT
 * from the client's tasks and schedules, the rest from its notes. Shown for review before the season starts.
 */
export function guessProfile(client: Pick<Client, 'id' | 'name' | 'notes'>, occurrences: Occurrence[], schedules: Schedule[]): YearEndProfile {
  const name = client.name.trim();
  const form: CompanyForm = /\bENK$/i.test(name) ? 'ENK' : /\b(ANS|DA)$/i.test(name) ? 'ANS' : /\bSA$/i.test(name) ? 'SA' : 'AS';
  const work = [...occurrences.filter((o) => o.clientId === client.id), ...schedules.filter((s) => s.clientId === client.id)];
  const titles = work.map((w) => w.title.toLowerCase());
  const notes = client.notes.toLowerCase();
  return {
    form,
    audited: /revisjonspliktig|\brevisor\b|\baudit/.test(notes) && !/ikke revisjonspliktig|fravalgt revisjon|not audited/.test(notes),
    employees: work.some((w) => w.taskType === 'payroll') || has(/lønn|a-melding|payroll/, ...titles),
    vat: work.some((w) => w.taskType === 'vat') || has(/merverdiavgift|\bmva\b|\bvat\b/, ...titles),
    inventory: has(/varelager|varetelling|inventory|stock count/, notes, ...titles),
    projects: has(/prosjekt|arbeid i gang|\bproject|\bwip\b/, notes),
    car: has(/\bbil\b|kjørebok|firmabil|company car/, notes),
  };
}

/** A rough number of hours for the year-end, to plan the season with. Change it per client. */
export function defaultHours(p: YearEndProfile): number {
  const base = { AS: 10, SA: 10, ANS: 6, ENK: 5, other: 6 }[p.form];
  return base + (p.audited ? 4 : 0) + (p.inventory ? 3 : 0) + (p.employees ? 2 : 0) + (p.projects ? 2 : 0);
}

// ── Milestones ──────────────────────────────────────────────────────────────────

export type MilestoneKey = 'docs' | 'payroll' | 'shareholders' | 'closing' | 'accounts' | 'auditor' | 'taxReturn' | 'approved' | 'filed' | 'assessment';
export type MilestoneState = 'todo' | 'doing' | 'done' | 'na';

export interface MilestoneDef {
  key: MilestoneKey;
  /** The step's name (Norwegian, as on a year-end checklist). */
  label: (p: YearEndProfile) => string;
  /** A column heading. */
  short: string;
  /** What it means. */
  hint: (p: YearEndProfile) => string;
  /** A deadline set by law or the authorities, or a target of your own (changeable in the season's settings). */
  kind: 'deadline' | 'target';
  /** Month and day, in the year after the regnskapsår. */
  md: (p: YearEndProfile) => string;
  /** Moves to the next working day when it falls on a weekend or public holiday, as these authorities' deadlines do. */
  workday: boolean;
  applies: (p: YearEndProfile) => boolean;
  /** For "create tasks for the steps": a task type, and a title that links back to this step. */
  taskType: TaskType;
  taskTitle: (p: YearEndProfile, year: number) => string;
}

const isCompany = (p: YearEndProfile) => p.form === 'AS' || p.form === 'SA';

export const MILESTONES: MilestoneDef[] = [
  {
    key: 'docs', short: 'Dokumenter', kind: 'target', md: () => '01-31', workday: false, applies: () => true, taskType: 'follow_up', taskTitle: () => '',
    label: () => 'Dokumentasjon mottatt',
    hint: () => 'Everything the client sends for the year-end has arrived: bank statements, open items, loans, stock count and the rest.',
  },
  {
    key: 'payroll', short: 'Lønn', kind: 'deadline', md: () => '01-31', workday: false, applies: (p) => p.employees, taskType: 'payroll', taskTitle: (_p, y) => `Sammenstillingsoppgaver ${y}`,
    label: () => 'Lønn avstemt og sammenstillingsoppgaver sendt',
    hint: () => 'Payroll reconciled against the a-meldinger, and each employee given their sammenstillingsoppgave by 31 January.',
  },
  {
    key: 'shareholders', short: 'Aksjonær', kind: 'deadline', md: () => '01-31', workday: true, applies: (p) => p.form === 'AS', taskType: 'reporting', taskTitle: (_p, y) => `Aksjonærregisteroppgave ${y}`,
    label: () => 'Aksjonærregisteroppgave levert',
    hint: () => 'The aksjonærregisteroppgave to Skatteetaten by 31 January: shareholders, share capital and dividends in the year.',
  },
  {
    key: 'closing', short: 'Avsluttet', kind: 'target', md: (p) => (p.audited ? '03-15' : '04-15'), workday: false, applies: () => true, taskType: 'annual', taskTitle: (_p, y) => `Årsavslutning ${y}`,
    label: () => 'Regnskapet avsluttet',
    hint: () => 'Every entry made; bank, ledgers, VAT and payroll reconciled; depreciation, stock and accruals done. Your own target.',
  },
  {
    key: 'accounts', short: 'Årsregnskap', kind: 'target', md: (p) => (p.audited ? '03-31' : '04-30'), workday: false, applies: () => true, taskType: 'annual', taskTitle: (p, y) => (isCompany(p) ? `Årsregnskap ${y}` : `Årsoppgjør ${y}`),
    label: (p) => (isCompany(p) ? 'Årsregnskap utarbeidet' : 'Næringsspesifikasjon utarbeidet'),
    hint: (p) => (isCompany(p) ? 'Annual accounts with notes, ready for review and signing. Your own target.' : 'The næringsspesifikasjon ready for the tax return. Your own target.'),
  },
  {
    key: 'auditor', short: 'Revisor', kind: 'target', md: () => '04-15', workday: false, applies: (p) => p.audited, taskType: 'annual', taskTitle: (_p, y) => `Årsregnskap ${y} sendt til revisor`,
    label: () => 'Sendt til revisor',
    hint: () => 'Accounts and documentation with the auditor in good time for the revisjonsberetning. Your own target.',
  },
  {
    key: 'taxReturn', short: 'Skattemelding', kind: 'deadline', md: () => '05-31', workday: true, applies: () => true, taskType: 'tax', taskTitle: (p, y) => (p.form === 'ANS' ? `Selskapsmelding ${y}` : `Skattemelding ${y}`),
    label: (p) => (p.form === 'ANS' ? 'Selskapsmelding levert' : 'Skattemelding levert'),
    hint: (p) => (p.form === 'ANS' ? 'The selskapsmelding by 31 May.' : 'The skattemelding with næringsspesifikasjon by 31 May.'),
  },
  {
    key: 'approved', short: 'Godkjent', kind: 'deadline', md: () => '06-30', workday: false, applies: isCompany, taskType: 'annual', taskTitle: (p, y) => (p.form === 'SA' ? `Årsmøte: godkjenning av årsregnskap ${y}` : `Generalforsamling: godkjenning av årsregnskap ${y}`),
    label: (p) => (p.form === 'SA' ? 'Årsregnskap godkjent på årsmøtet' : 'Årsregnskap godkjent på generalforsamling'),
    hint: (p) => (p.form === 'SA' ? 'Signed by the board and approved by the årsmøte within six months of the year-end.' : 'Signed by the board and approved by the ordinary generalforsamling within six months of the year-end.'),
  },
  {
    key: 'filed', short: 'Brreg', kind: 'deadline', md: () => '07-31', workday: true, applies: isCompany, taskType: 'annual', taskTitle: (_p, y) => `Årsregnskap ${y} til Regnskapsregisteret`,
    label: () => 'Årsregnskap sendt Regnskapsregisteret',
    hint: () => 'The approved accounts to the Regnskapsregisteret in Brønnøysund by 31 July. A late-filing fee runs after that.',
  },
  {
    key: 'assessment', short: 'Skatteoppgjør', kind: 'target', md: () => '11-30', workday: false, applies: () => true, taskType: 'tax', taskTitle: (_p, y) => `Kontroll av skatteoppgjør ${y}`,
    label: () => 'Skatteoppgjør kontrollert',
    hint: () => 'The tax assessment checked against the tax return when it arrives. Your own target.',
  },
];
export const MILESTONE = Object.fromEntries(MILESTONES.map((m) => [m.key, m])) as Record<MilestoneKey, MilestoneDef>;
export const milestonesFor = (p: YearEndProfile) => MILESTONES.filter((m) => m.applies(p));

// ── Seasons and deadlines ───────────────────────────────────────────────────────

/** The regnskapsår whose year-end is under way: from September a year's own, until then the year before's. */
export function seasonFor(today: ISODate): number {
  const [y, m] = parts(today);
  return m >= 9 ? y : y - 1;
}

export interface Due {
  date: ISODate;
  /** The date before any move or override. */
  original: ISODate;
  /** Moved to the next working day. */
  moved: boolean;
  /** Set by hand for this client. */
  overridden: boolean;
}

export interface SeasonSettings {
  /** Hours a week you can give the year-end. */
  capacity: number;
  /** "MM-DD": the earliest you start closing a client's books in the new year. */
  earliest: string;
  /** Your own targets ("MM-DD"), replacing the defaults. */
  targets: Partial<Record<MilestoneKey, string>>;
  /** Days a client has to send the documents after you ask (counted from 1 January when asked before the year ends). */
  docsDays: number;
  /** Asking adds a follow-up task due on the deadline: it reminds you, and closes itself when everything is in. */
  followUp: boolean;
  /** Your own question for Tripletex's assistant, with {år} for the year; empty for Ledger's. */
  docsPrompt: string;
}
const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const isMonthDay = (s: unknown): s is string => typeof s === 'string' && MD.test(s);

export function readSeasonSettings(raw: unknown): SeasonSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const targets: SeasonSettings['targets'] = {};
  if (r.targets && typeof r.targets === 'object') {
    for (const [k, v] of Object.entries(r.targets as Record<string, unknown>)) {
      if (k in MILESTONE && MILESTONE[k as MilestoneKey].kind === 'target' && isMonthDay(v)) targets[k as MilestoneKey] = v;
    }
  }
  const capacity = Number(r.capacity);
  const docsDays = Number(r.docsDays);
  return {
    capacity: r.capacity != null && Number.isFinite(capacity) && capacity >= 1 && capacity <= 80 ? Math.round(capacity) : 20,
    earliest: isMonthDay(r.earliest) ? r.earliest : '01-15',
    targets,
    docsDays: r.docsDays != null && Number.isInteger(docsDays) && docsDays >= 1 && docsDays <= 90 ? docsDays : DOCS_DAYS,
    followUp: bool(r.followUp, true),
    docsPrompt: typeof r.docsPrompt === 'string' ? r.docsPrompt.trim().slice(0, PROMPT_MAX) : '',
  };
}

/** A month and day in a year; a day past the month's end (31 April, 29 February in a common year) is its last day. */
export function onDay(year: number, md: string): ISODate {
  const [m, d] = md.split('-').map(Number);
  return fromParts(year, m, Math.min(d, daysInMonth(year, m)));
}

/** When a step is due for the regnskapsår `year`. */
export function dueFor(def: MilestoneDef, year: number, p: YearEndProfile, o: { targets?: SeasonSettings['targets']; override?: ISODate | null } = {}): Due {
  const md = def.kind === 'target' ? o.targets?.[def.key] ?? def.md(p) : def.md(p);
  const original = onDay(year + 1, md);
  if (o.override && isISODate(o.override)) return { date: o.override, original, moved: false, overridden: o.override !== original };
  // Always by Norway's calendar: these are Norwegian deadlines, whatever the workspace's own holiday setting.
  const date = def.workday ? toBusinessDay(original, 1, 'NO') : original;
  return { date, original, moved: date !== original, overridden: false };
}

// ── A client's season ───────────────────────────────────────────────────────────

export interface MilestoneEntry { state?: MilestoneState; on?: ISODate | null; note?: string; due?: ISODate | null }
export interface ChecklistEntry { done?: boolean; na?: boolean; on?: ISODate | null }
export type PhaseKey = 'plan' | 'books' | 'entries' | 'report' | 'wrap';
export interface CustomItem { id: string; text: string; phase: PhaseKey; done: boolean; on: ISODate | null }

export interface YearEndData {
  /** False: left out of this season (handled elsewhere, no longer a client…). */
  inScope: boolean;
  profile: YearEndProfile;
  estHours: number | null;
  /** The Monday of the week the closing work is planned to start. */
  plannedWeek: ISODate | null;
  /** When you started the closing work (from the queue of clients ready to start); the step is in progress from then. */
  startedOn: ISODate | null;
  /** How many weeks it is spread over. */
  planWeeks: number;
  /** The generalforsamling or årsmøte. */
  gfDate: ISODate | null;
  milestones: Partial<Record<MilestoneKey, MilestoneEntry>>;
  checklist: Record<string, ChecklistEntry>;
  custom: CustomItem[];
  /** The documentation for this year-end: what the client sends and what you have in place (see yearEndDocs.ts). */
  docs: DocItem[];
  /** Lists made before: ids of the client's documents that belonged to this year-end. They move into `docs` when changed. */
  docIds: string[];
  docsRequestedOn: ISODate | null;
  /** When the client is to have sent the documents: the date given when asking, or set by hand. */
  docsDueBy: ISODate | null;
  /** The follow-up task that reminds you on that date. */
  docsTaskId: string | null;
  /** The saldobalanse, checked against the document list (see trialBalance.ts). */
  tb: TrialBalance | null;
  notes: string;
  /** Carried to next year's season: "husk til neste år". */
  nextYear: string;
  /** For the draft protocol. */
  gf: { chair: string; dividend: string; place: string; withoutMeeting: boolean };
  /** Open tasks for steps that no longer apply, which you chose to keep. */
  keptTasks: string[];
}

const STATES: MilestoneState[] = ['todo', 'doing', 'done', 'na'];
export const PHASE_KEYS: PhaseKey[] = ['plan', 'books', 'entries', 'report', 'wrap'];
const str = (v: unknown, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
const dateOrNull = (v: unknown) => (isISODate(v) ? v : null);
const bool = (v: unknown, d = false) => (typeof v === 'boolean' ? v : d);

export function readProfile(raw: unknown, fallback: YearEndProfile): YearEndProfile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    form: FORMS.some((f) => f.value === r.form) ? (r.form as CompanyForm) : fallback.form,
    audited: bool(r.audited, fallback.audited), employees: bool(r.employees, fallback.employees), vat: bool(r.vat, fallback.vat),
    inventory: bool(r.inventory, fallback.inventory), projects: bool(r.projects, fallback.projects), car: bool(r.car, fallback.car),
  };
}

/** Reads a stored season defensively: anything missing or malformed gets its default. */
export function readYearEnd(raw: unknown, fallback: YearEndProfile): YearEndData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const milestones: YearEndData['milestones'] = {};
  if (r.milestones && typeof r.milestones === 'object') {
    for (const [k, v] of Object.entries(r.milestones as Record<string, unknown>)) {
      if (!(k in MILESTONE) || !v || typeof v !== 'object') continue;
      const e = v as Record<string, unknown>;
      const entry: MilestoneEntry = {};
      if (STATES.includes(e.state as MilestoneState)) entry.state = e.state as MilestoneState;
      if (isISODate(e.on)) entry.on = e.on;
      if (isISODate(e.due)) entry.due = e.due;
      if (str(e.note)) entry.note = str(e.note, 1000);
      milestones[k as MilestoneKey] = entry;
    }
  }
  const checklist: YearEndData['checklist'] = {};
  if (r.checklist && typeof r.checklist === 'object') {
    for (const [k, v] of Object.entries(r.checklist as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const e = v as Record<string, unknown>;
      checklist[k.slice(0, 80)] = { done: bool(e.done), na: bool(e.na), on: dateOrNull(e.on) };
    }
  }
  const custom = Array.isArray(r.custom) ? r.custom.flatMap((c): CustomItem[] => {
    if (!c || typeof c !== 'object') return [];
    const e = c as Record<string, unknown>;
    const text = str(e.text, 300).trim();
    if (!text || typeof e.id !== 'string') return [];
    return [{ id: e.id.slice(0, 80), text, phase: PHASE_KEYS.includes(e.phase as PhaseKey) ? (e.phase as PhaseKey) : 'report', done: bool(e.done), on: dateOrNull(e.on) }];
  }).slice(0, 60) : [];
  const gf = (r.gf && typeof r.gf === 'object' ? r.gf : {}) as Record<string, unknown>;
  const hours = Number(r.estHours);
  const planWeeks = Number(r.planWeeks);
  const week = dateOrNull(r.plannedWeek);
  return {
    inScope: bool(r.inScope, true),
    profile: readProfile(r.profile, fallback),
    estHours: r.estHours === null || r.estHours === undefined || r.estHours === '' || !Number.isFinite(hours) ? null : Math.max(0, Math.min(500, Math.round(hours * 2) / 2)),
    plannedWeek: week ? startOfWeek(week) : null,
    startedOn: dateOrNull(r.startedOn),
    planWeeks: Number.isInteger(planWeeks) && planWeeks >= 1 && planWeeks <= 8 ? planWeeks : 1,
    gfDate: dateOrNull(r.gfDate),
    milestones, checklist, custom,
    docs: readDocs(r.docs),
    docIds: Array.isArray(r.docIds) ? [...new Set(r.docIds.filter((x): x is string => typeof x === 'string'))].slice(0, 100) : [],
    docsRequestedOn: dateOrNull(r.docsRequestedOn),
    docsDueBy: dateOrNull(r.docsDueBy),
    docsTaskId: typeof r.docsTaskId === 'string' && r.docsTaskId.length <= 80 ? r.docsTaskId : null,
    tb: readTb(r.tb),
    notes: str(r.notes),
    nextYear: str(r.nextYear),
    gf: { chair: str(gf.chair, 200), dividend: str(gf.dividend, 100), place: str(gf.place, 200), withoutMeeting: bool(gf.withoutMeeting) },
    keptTasks: Array.isArray(r.keptTasks) ? [...new Set(r.keptTasks.filter((x): x is string => typeof x === 'string' && x.length <= 80))].slice(-200) : [],
  };
}

/**
 * A new season for a client: last season's profile, hours and chair carry over, and its document list (for `year`,
 * nothing ticked or asked for); statuses, plan and notes start fresh.
 */
export function newYearEnd(profile: YearEndProfile, prev?: YearEndData | null, chair?: string | null, year?: number): YearEndData {
  const p = prev?.profile ?? profile;
  const docs = prev && year ? carryOver(prev.docs, year - 1, year, uid) : [];
  return { ...readYearEnd({ profile: p, estHours: prev?.estHours ?? defaultHours(p), gf: { chair: prev?.gf.chair || chair || '', place: prev?.gf.place ?? '' } }, p), docs };
}

// ── Linking the tasks you already have ──────────────────────────────────────────

// A planning call or a meeting about the year-end is not the step itself.
const NOT_THE_STEP = /planlegg|planning|\bplan\b|møte\b|meeting|\bcall\b|samtale/;

/** Task titles (Norwegian or English) and the step they are. Checked in this order: the first match wins. */
const TITLE_RULES: [MilestoneKey, RegExp, boolean?][] = [
  ['shareholders', /aksjonærregister|shareholder register|rf-?1086/],
  ['payroll', /sammenstillingsoppgave|lønnsavstemming|avstemming av lønn|lønn avstemt|payroll (summary|reconciliation)|year-end payroll/],
  ['assessment', /skatteoppgjør|tax assessment/],
  ['auditor', /revisor|auditor/],
  ['approved', /godkjen|generalforsamling|årsmøte|board approval|general meeting|approve the accounts/],
  ['filed', /regnskapsregister|brønnøysund|brreg|årsregnskap\w*\s.*\b(sendt|sendes|levert|leveres|innsend\w*|altinn)\b|annual accounts.*\b(filed|submitted)\b|file the annual accounts/],
  ['taxReturn', /skattemelding|næringsspesifikasjon|selskapsmelding|tax return/],
  ['closing', /årsavslutning|regnskapet (er )?avsluttet|avslutt\w* regnskapet|årsoppgjørsposteringer|year-end clos|close the (books|year)/, true],
  ['accounts', /årsregnskap|årsoppgjør|annual accounts|year-end accounts/, true],
];
const VAT = /merverdiavgift|\bmva\b|\bvat\b/;

/** The step a task is, from its title, or null when it isn't a year-end step. */
export function classifyTitle(title: string): MilestoneKey | null {
  const t = title.toLowerCase();
  if (VAT.test(t)) return null; // the VAT return ("skattemelding for merverdiavgift") is not part of the year-end
  for (const [key, re, notPlanning] of TITLE_RULES) {
    if (re.test(t)) return notPlanning && NOT_THE_STEP.test(t) ? null : key;
  }
  return null;
}

/**
 * A client's year-end tasks for the regnskapsår `year`, by step: tasks for a period ending 31 December that year
 * (an imported "12.2026" or "2026", a yearly schedule) and one-off tasks due in the season after it.
 */
export function seasonTasks(clientId: string, year: number, occurrences: Occurrence[]): Map<MilestoneKey, Occurrence[]> {
  const out = new Map<MilestoneKey, Occurrence[]>();
  const end = `${year}-12-31`, from = `${year}-12-01`, to = `${year + 1}-11-30`;
  for (const o of occurrences) {
    if (o.clientId !== clientId || o.status === 'cancelled') continue;
    const inSeason = o.periodEnd ? o.periodEnd === end : o.dueDate >= from && o.dueDate <= to;
    if (!inSeason) continue;
    const key = classifyTitle(o.title);
    if (key) out.set(key, [...(out.get(key) ?? []), o]);
  }
  return out;
}

export interface StrayTask { key: MilestoneKey; task: Occurrence }

/**
 * Open tasks for steps that don't apply to the client: left out by its profile (no employees, not audited, not an AS…)
 * or marked not applicable. Usually a profile change made them; the tasks you chose to keep are left out.
 */
export function strayTasks(data: Pick<YearEndData, 'profile' | 'milestones' | 'keptTasks'>, tasks: Map<MilestoneKey, Occurrence[]>): StrayTask[] {
  const applies = new Set(milestonesFor(data.profile).map((m) => m.key));
  const out: StrayTask[] = [];
  for (const m of MILESTONES) {
    if (applies.has(m.key) && data.milestones[m.key]?.state !== 'na') continue;
    for (const task of tasks.get(m.key) ?? []) if (isOpen(task.status) && !data.keptTasks.includes(task.id)) out.push({ key: m.key, task });
  }
  return out;
}

// ── Checklist and documents ─────────────────────────────────────────────────────

export const PHASES: { key: PhaseKey; label: string; hint: string }[] = [
  { key: 'plan', label: 'Planlegging', hint: 'Before the year ends' },
  { key: 'books', label: 'Avstemming', hint: 'Reconcile the books' },
  { key: 'entries', label: 'Årsoppgjørsposteringer', hint: 'Year-end entries' },
  { key: 'report', label: 'Rapportering og kontroll', hint: 'Accounts, notes and review' },
  { key: 'wrap', label: 'Avslutning', hint: 'Invoice, archive, next year' },
];

export interface ChecklistDef { id: string; phase: PhaseKey; text: string; applies?: (p: YearEndProfile) => boolean }
export const CHECKLIST: ChecklistDef[] = [
  { id: 'plan-agreement', phase: 'plan', text: 'Oppdragsavtalen er gjennomgått' },
  { id: 'plan-deadlines', phase: 'plan', text: 'Frister er avtalt med kunden', applies: (p) => !p.audited },
  { id: 'plan-deadlines-auditor', phase: 'plan', text: 'Frister er avtalt med kunden og revisor', applies: (p) => p.audited },
  { id: 'plan-lastyear', phase: 'plan', text: 'Fjorårets notater og merknader er gjennomgått' },
  { id: 'plan-docs', phase: 'plan', text: 'Dokumentlisten er sendt til kunden' },
  { id: 'plan-inventory', phase: 'plan', text: 'Varetellingen per 31.12 er avtalt', applies: (p) => p.inventory },
  { id: 'books-entries', phase: 'books', text: 'Alle bilag for året er bokført' },
  { id: 'books-bank', phase: 'books', text: 'Bankkontoene er avstemt per 31.12' },
  { id: 'books-ledgers', phase: 'books', text: 'Kunde- og leverandørreskontro er avstemt mot hovedboken' },
  { id: 'books-vat', phase: 'books', text: 'Merverdiavgiften er avstemt for alle terminer', applies: (p) => p.vat },
  { id: 'books-payroll', phase: 'books', text: 'Lønn, forskuddstrekk og arbeidsgiveravgift er avstemt mot a-meldingene', applies: (p) => p.employees },
  { id: 'books-holiday', phase: 'books', text: 'Feriepenger og arbeidsgiveravgift av feriepenger er avsatt', applies: (p) => p.employees },
  { id: 'books-taxaccount', phase: 'books', text: 'Skattetrekkskontoen er avstemt', applies: (p) => p.employees },
  { id: 'books-loans', phase: 'books', text: 'Lån og leasing er avstemt mot årsoppgavene' },
  { id: 'books-owners', phase: 'books', text: 'Mellomværende med eiere og nærstående er avstemt' },
  { id: 'entries-depreciation', phase: 'entries', text: 'Avskrivningene er bokført og anleggsregisteret oppdatert' },
  { id: 'entries-inventory', phase: 'entries', text: 'Varelageret er vurdert og bokført', applies: (p) => p.inventory },
  { id: 'entries-wip', phase: 'entries', text: 'Arbeid i gang og ikke fakturerte inntekter er periodisert', applies: (p) => p.projects },
  { id: 'entries-accruals', phase: 'entries', text: 'Påløpte og forskuddsbetalte kostnader er periodisert' },
  { id: 'entries-receivables', phase: 'entries', text: 'Tap på fordringer er vurdert' },
  { id: 'entries-provisions', phase: 'entries', text: 'Avsetninger for forpliktelser er vurdert' },
  { id: 'entries-car', phase: 'entries', text: 'Privat bruk av bil er vurdert og bokført', applies: (p) => p.car },
  { id: 'entries-tax', phase: 'entries', text: 'Skattekostnaden er beregnet (betalbar og utsatt skatt)', applies: isCompany },
  { id: 'entries-dividend', phase: 'entries', text: 'Utbytte er avklart med kunden', applies: (p) => p.form === 'AS' },
  { id: 'entries-private', phase: 'entries', text: 'Private uttak og innskudd er avstemt', applies: (p) => p.form === 'ENK' },
  { id: 'report-analytics', phase: 'report', text: 'Analytisk gjennomgang mot fjoråret: store avvik er forklart' },
  { id: 'report-notes', phase: 'report', text: 'Notene er utarbeidet', applies: isCompany },
  { id: 'report-review', phase: 'report', text: 'Kvalitetskontroll er gjennomført' },
  { id: 'report-confirm', phase: 'report', text: 'Kunden har bekreftet at alle opplysninger er gitt' },
  { id: 'report-signed', phase: 'report', text: 'Årsregnskapet er signert av styret', applies: isCompany },
  { id: 'wrap-invoice', phase: 'wrap', text: 'Årsoppgjøret er fakturert' },
  { id: 'wrap-archive', phase: 'wrap', text: 'Dokumentasjonen er arkivert' },
  { id: 'wrap-nextyear', phase: 'wrap', text: 'Notater til neste år er skrevet' },
];

export interface ChecklistRow { id: string; phase: PhaseKey; text: string; done: boolean; na: boolean; on: ISODate | null; custom: boolean }
/** The checklist for a client: the items that apply to its profile, then its own. */
export function checklistFor(d: YearEndData): ChecklistRow[] {
  const std = CHECKLIST.filter((c) => !c.applies || c.applies(d.profile)).map((c) => {
    const e = d.checklist[c.id] ?? {};
    return { id: c.id, phase: c.phase, text: c.text, done: !!e.done && !e.na, na: !!e.na, on: e.on ?? null, custom: false };
  });
  return [...std, ...d.custom.map((c) => ({ id: c.id, phase: c.phase, text: c.text, done: c.done, na: false, on: c.on, custom: true }))];
}

/** Ticked and total checklist items, leaving out those that don't apply. */
export function checklistProgress(rows: ChecklistRow[]) {
  const live = rows.filter((r) => !r.na);
  return { done: live.filter((r) => r.done).length, total: live.length };
}

// ── Where each step stands ──────────────────────────────────────────────────────

export interface MilestoneView {
  def: MilestoneDef;
  key: MilestoneKey;
  label: string;
  due: Due;
  state: MilestoneState;
  /** Not done, and its date has passed. */
  overdue: boolean;
  /** Days until it is due (negative once passed). */
  daysLeft: number;
  /**
   * Where the state comes from: set by hand, the tasks, the documents, the checklist, Enhetsregisteret, started from the
   * queue (the closing work, until the checklist is done), or nothing yet.
   */
  source: 'manual' | 'tasks' | 'documents' | 'checklist' | 'registry' | 'started' | 'none';
  tasks: Occurrence[];
  doneOn: ISODate | null;
  note: string;
}

const doneDate = (o: Occurrence) => (o.completedAt ? localISODate(new Date(o.completedAt)) : o.dueDate);
const latest = (dates: (ISODate | null | undefined)[]) => dates.filter((d): d is ISODate => !!d).sort().at(-1) ?? null;
export const isLive = (s: MilestoneState) => s === 'todo' || s === 'doing';

export function milestoneViews(a: {
  year: number; today: ISODate; data: YearEndData; tasks: Map<MilestoneKey, Occurrence[]>;
  /** The season's documentation list (seasonDocItems: with a list made before included). */
  docs: DocItem[];
  targets?: SeasonSettings['targets'];
  /** The last regnskapsår Enhetsregisteret shows as filed, when the client's facts have been fetched. */
  filedYear?: number | null;
}): MilestoneView[] {
  const { data } = a;
  const books = checklistFor(data).filter((c) => (c.phase === 'books' || c.phase === 'entries') && !c.na);
  return milestonesFor(data.profile).map((def) => {
    const entry = data.milestones[def.key] ?? {};
    const due = dueFor(def, a.year, data.profile, { targets: a.targets, override: entry.due });
    const tasks = a.tasks.get(def.key) ?? [];
    let state: MilestoneState = 'todo', source: MilestoneView['source'] = 'none', doneOn: ISODate | null = null;
    // The register is the proof that the accounts were filed: it wins over anything but a date set by hand, or N/A.
    if (def.key === 'filed' && a.filedYear != null && a.filedYear >= a.year && entry.state !== 'done' && entry.state !== 'na') {
      state = 'done'; source = 'registry';
    } else if (entry.state) {
      state = entry.state; source = 'manual'; doneOn = entry.state === 'done' ? entry.on ?? null : null;
    } else if (tasks.length) {
      source = 'tasks';
      if (tasks.every((t) => t.status === 'done')) { state = 'done'; doneOn = latest(tasks.map(doneDate)); }
      else if (tasks.some((t) => t.status !== 'todo')) state = 'doing';
    } else if (def.key === 'docs') {
      // The step is the client's part: done when everything asked for has come in. A list of only your own part counts as a whole.
      const own = fromClient(a.docs);
      const docs = own.length ? own : a.docs.filter((d) => !d.na);
      if (docs.length) {
        source = 'documents';
        if (docs.every((d) => d.done)) { state = 'done'; doneOn = latest(docs.map((d) => d.doneOn)); }
        else if (docs.some((d) => d.done || d.requestedOn)) state = 'doing';
      }
    } else if (def.key === 'closing' && (books.some((c) => c.done) || data.startedOn)) {
      // Started from the queue, or the reconciliations begun: in progress until the checklist is done.
      source = books.some((c) => c.done) ? 'checklist' : 'started';
      if (books.length && books.every((c) => c.done)) { state = 'done'; doneOn = latest(books.map((c) => c.on)); } else state = 'doing';
    }
    const daysLeft = diffDays(due.date, a.today);
    return { def, key: def.key, label: def.label(data.profile), due, state, source, tasks, doneOn, note: entry.note ?? '', overdue: isLive(state) && daysLeft < 0, daysLeft };
  });
}

/** Done and total steps, leaving out those that don't apply. */
export function progressOf(views: MilestoneView[]) {
  const live = views.filter((v) => v.state !== 'na');
  const done = live.filter((v) => v.state === 'done').length;
  return { done, total: live.length, ratio: live.length ? done / live.length : 0 };
}

/** The next step: the first one not done, in order. */
export const nextStep = (views: MilestoneView[]) => views.find((v) => isLive(v.state)) ?? null;

export type RiskLevel = 'ok' | 'watch' | 'late';
export type RiskReason = { kind: 'overdue' | 'soon'; key: MilestoneKey; days: number } | { kind: 'docs'; days: number } | { kind: 'plan'; days: number };
export interface Risk { level: RiskLevel; reasons: RiskReason[] }

/**
 * How a client stands: late once a statutory deadline has passed; worth watching when one is three weeks off, your own
 * target has passed, the documents have been awaited three weeks, or the plan finishes after the target for closing.
 */
export function riskOf(views: MilestoneView[], data: YearEndData, docs: DocItem[], today: ISODate): Risk {
  const reasons: RiskReason[] = [];
  let level: RiskLevel = 'ok';
  const raise = (to: RiskLevel) => { if (to === 'late' || level === 'ok') level = to; };
  for (const v of views) {
    if (!isLive(v.state)) continue;
    if (v.overdue) { reasons.push({ kind: 'overdue', key: v.key, days: -v.daysLeft }); raise(v.def.kind === 'deadline' ? 'late' : 'watch'); }
    else if (v.def.kind === 'deadline' && v.daysLeft <= 21) { reasons.push({ kind: 'soon', key: v.key, days: v.daysLeft }); raise('watch'); }
  }
  const docsOpen = views.some((v) => v.key === 'docs' && isLive(v.state));
  const waited = docsSummary(docs, today).waitingDays;
  if (docsOpen && waited !== null && waited >= 21) { reasons.push({ kind: 'docs', days: waited }); raise('watch'); }
  const closing = views.find((v) => v.key === 'closing');
  if (closing && isLive(closing.state) && data.plannedWeek) {
    const finish = addDays(data.plannedWeek, 7 * data.planWeeks - 3); // the Friday of the last week
    if (finish > closing.due.date) { reasons.push({ kind: 'plan', days: diffDays(finish, closing.due.date) }); raise('watch'); }
  }
  return { level, reasons };
}

// ── The whole season ────────────────────────────────────────────────────────────

export interface SeasonClient {
  clientId: string;
  data: YearEndData;
  views: MilestoneView[];
  docs: DocItem[];
}

export interface DeadlineSummary {
  key: MilestoneKey;
  def: MilestoneDef;
  /** The date most clients have (the statutory or default one). */
  date: ISODate;
  moved: boolean;
  total: number;
  done: number;
  overdue: number;
  /** Clients still to do, nearest date first. */
  open: { clientId: string; due: ISODate }[];
}

/** Each step across the clients it applies to: how many are done, and which are left. */
export function deadlineSummary(clients: SeasonClient[]): DeadlineSummary[] {
  return MILESTONES.flatMap((def) => {
    const rows = clients.flatMap((c) => c.views.filter((v) => v.key === def.key && v.state !== 'na').map((v) => ({ c, v })));
    if (!rows.length) return [];
    const dates = new Map<ISODate, number>();
    for (const { v } of rows) if (!v.due.overridden) dates.set(v.due.date, (dates.get(v.due.date) ?? 0) + 1);
    const common = [...dates].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? rows[0].v.due.date;
    const moved = rows.some(({ v }) => v.due.date === common && v.due.moved);
    const open = rows.filter(({ v }) => isLive(v.state)).map(({ c, v }) => ({ clientId: c.clientId, due: v.due.date })).sort((a, b) => a.due.localeCompare(b.due));
    return [{ key: def.key, def, date: common, moved, total: rows.length, done: rows.filter(({ v }) => v.state === 'done').length, overdue: rows.filter(({ v }) => v.overdue).length, open }];
  });
}

export interface FocusItem {
  kind: 'overdue' | 'due' | 'request' | 'remind' | 'week' | 'gf' | 'plan';
  /** One client, or several for a gathered item ("send the document list to 12 clients"). */
  clientIds: string[];
  key?: MilestoneKey;
  days: number;
  score: number;
}

/** What needs you next across the season, most urgent first. `docsDays`: the days clients have to send documents. */
export function focusItems(clients: SeasonClient[], year: number, today: ISODate, docsDays = DOCS_DAYS): FocusItem[] {
  const out: FocusItem[] = [];
  const thisWeek = startOfWeek(today);
  const toRequest: string[] = [], unplanned: string[] = [];
  for (const c of clients) {
    for (const v of c.views) {
      if (!isLive(v.state) || v.key === 'docs') continue;
      const statutory = v.def.kind === 'deadline';
      if (v.overdue) out.push({ kind: 'overdue', clientIds: [c.clientId], key: v.key, days: -v.daysLeft, score: (statutory ? -1000 : -500) + v.daysLeft });
      else if (v.daysLeft <= (statutory ? 21 : 10)) out.push({ kind: 'due', clientIds: [c.clientId], key: v.key, days: v.daysLeft, score: v.daysLeft + (statutory ? 0 : 10) });
    }
    const docsView = c.views.find((v) => v.key === 'docs');
    if (docsView && isLive(docsView.state)) {
      const own = fromClient(c.docs);
      // Nothing asked for yet (or no list): ask. Past the deadline with something still missing: remind (days late).
      if (!own.some((d) => d.done || d.requestedOn)) { if (today >= `${year}-11-15`) toRequest.push(c.clientId); }
      else {
        const due = docsDue(c.docs, c.data.docsDueBy, today, year, docsDays);
        // Ahead of steps that aren't close yet: a client who is late holds up everything after it, and a reminder takes a minute.
        if (due?.overdue) out.push({ kind: 'remind', clientIds: [c.clientId], days: -due.daysLeft, score: 10 - Math.min(8, -due.daysLeft) });
      }
    }
    const closing = c.views.find((v) => v.key === 'closing');
    const open = !!closing && isLive(closing.state);
    if (open && c.data.plannedWeek && c.data.plannedWeek <= thisWeek && addDays(c.data.plannedWeek, 7 * c.data.planWeeks) > thisWeek) {
      out.push({ kind: 'week', clientIds: [c.clientId], days: 0, score: 4 });
    }
    if (open && !c.data.plannedWeek) unplanned.push(c.clientId);
    const gf = c.views.find((v) => v.key === 'approved');
    if (gf && isLive(gf.state) && !c.data.gfDate && today >= `${year + 1}-04-01`) out.push({ kind: 'gf', clientIds: [c.clientId], days: gf.daysLeft, score: 20 });
  }
  if (toRequest.length) out.push({ kind: 'request', clientIds: toRequest, days: 0, score: today >= `${year + 1}-01-01` ? 12 : 40 });
  if (unplanned.length && today >= `${year}-11-01`) out.push({ kind: 'plan', clientIds: unplanned, days: 0, score: today >= `${year + 1}-01-01` ? 14 : 45 });
  return out.sort((a, b) => a.score - b.score);
}

// ── Ready to start ──────────────────────────────────────────────────────────────

export interface QueueItem {
  clientId: string;
  /** Everything from the client is in; otherwise only a little is still missing. */
  ready: boolean;
  /** What the client still has to send, for one nearly ready. */
  missing: DocItem[];
  /** Since when everything has been in, as far as the list says. */
  since: ISODate | null;
  closing: MilestoneView;
  /** The Monday of the week to start in, to finish the closing by its date in the weeks it is planned over. */
  startBy: ISODate;
  plannedWeek: ISODate | null;
  hours: number;
}

/** At most this many of the client's documents missing, and at least as many in, counts as nearly ready. */
export const NEARLY = 2;
const AFTER_CLOSING: MilestoneKey[] = ['accounts', 'auditor', 'taxReturn', 'approved', 'filed'];

/**
 * The clients whose closing work can start: everything they send is in (or the documents step is done or doesn't
 * apply), and neither the closing nor anything after it has begun. Then those with only a little missing. Each group
 * most urgent first: the week to start in to make the closing date, the week planned, then who has waited longest.
 */
export function readyQueue(clients: SeasonClient[]): QueueItem[] {
  const out: QueueItem[] = [];
  for (const c of clients) {
    const closing = c.views.find((v) => v.key === 'closing');
    const docs = c.views.find((v) => v.key === 'docs');
    if (!closing || closing.state !== 'todo' || !docs) continue;
    if (c.views.some((v) => AFTER_CLOSING.includes(v.key) && (v.state === 'doing' || v.state === 'done'))) continue;
    const startBy = startOfWeek(addDays(closing.due.date, -7 * c.data.planWeeks + 1));
    const base = { clientId: c.clientId, closing, startBy, plannedWeek: c.data.plannedWeek, hours: c.data.estHours ?? defaultHours(c.data.profile) };
    if (docs.state === 'done' || docs.state === 'na') {
      out.push({ ...base, ready: true, missing: [], since: docs.doneOn });
      continue;
    }
    const own = fromClient(c.docs);
    const missing = own.filter((d) => !d.done);
    if (docs.source === 'documents' && missing.length && missing.length <= NEARLY && own.length - missing.length >= missing.length) {
      out.push({ ...base, ready: false, missing, since: null });
    }
  }
  const order = (a: QueueItem, b: QueueItem) => Number(b.ready) - Number(a.ready) || a.startBy.localeCompare(b.startBy)
    || (a.plannedWeek ?? '9999').localeCompare(b.plannedWeek ?? '9999') || (a.since ?? '9999').localeCompare(b.since ?? '9999');
  return out.sort(order);
}

// ── Planning the season ─────────────────────────────────────────────────────────

/** The Mondays from the week of `from` to the week of `to`. */
export function weeksBetween(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let w = startOfWeek(from); w <= to; w = addDays(w, 7)) out.push(w);
  return out;
}

/** The hours a week holds: fewer when public holidays (Easter, 1 and 17 May, Ascension) fall on weekdays. */
export function weekCapacity(monday: ISODate, capacity: number, cal: HolidayCalendar): number {
  let days = 0;
  for (let i = 0; i < 5; i++) if (!isHoliday(addDays(monday, i), cal)) days++;
  return (capacity * days) / 5;
}

export interface PlanInput { clientId: string; hours: number; earliest: ISODate; latest: ISODate; name?: string }
export interface PlanResult { clientId: string; week: ISODate; weeks: number; late: boolean; overbooked: boolean }

/**
 * Spreads the clients' year-end work over the weeks, earliest deadline first: each goes in the first week (or run of
 * weeks, when it is bigger than a week's capacity) from its earliest start that still has room and finishes by its
 * latest. Weeks already planned (`fixed`) count against the room. When nothing in time has room, it goes where the
 * load is lightest and is marked overbooked; when even its earliest start is too late, it is marked late.
 */
export function autoPlan(inputs: PlanInput[], o: { capacity: number; cal: HolidayCalendar; fixed?: { week: ISODate; weeks: number; hours: number }[] }): PlanResult[] {
  const load = new Map<ISODate, number>();
  const add = (w: ISODate, h: number) => load.set(w, (load.get(w) ?? 0) + h);
  for (const f of o.fixed ?? []) for (let k = 0; k < f.weeks; k++) add(addDays(f.week, 7 * k), f.hours / f.weeks);
  const cap = Math.max(1, o.capacity);
  const order = [...inputs].sort((a, b) => a.latest.localeCompare(b.latest) || b.hours - a.hours || (a.name ?? a.clientId).localeCompare(b.name ?? b.clientId));
  const out: PlanResult[] = [];
  for (const c of order) {
    const weeks = Math.min(8, Math.max(1, Math.ceil(c.hours / cap)));
    const per = c.hours / weeks;
    const first = startOfWeek(c.earliest);
    const lastStart = addDays(startOfWeek(c.latest), -7 * (weeks - 1));
    const late = lastStart < first;
    const candidates = weeksBetween(first, late ? first : lastStart);
    const span = (s: ISODate) => Array.from({ length: weeks }, (_, k) => addDays(s, 7 * k));
    const over = (s: ISODate) => Math.max(...span(s).map((w) => (load.get(w) ?? 0) + per - weekCapacity(w, cap, o.cal)));
    let start = candidates.find((s) => over(s) <= 1e-9);
    const overbooked = !start;
    start ??= [...candidates].sort((a, b) => over(a) - over(b) || a.localeCompare(b))[0];
    for (const w of span(start)) add(w, per);
    out.push({ clientId: c.clientId, week: start, weeks, late, overbooked });
  }
  return out;
}

/** The planned hours in each week, from the clients' plans. */
export function weekLoad(plans: { week: ISODate | null; weeks: number; hours: number }[]): Map<ISODate, number> {
  const load = new Map<ISODate, number>();
  for (const p of plans) {
    if (!p.week) continue;
    for (let k = 0; k < p.weeks; k++) { const w = addDays(p.week, 7 * k); load.set(w, (load.get(w) ?? 0) + p.hours / p.weeks); }
  }
  return load;
}

/** The earliest week and the target date for a client's closing work. */
export function planWindow(year: number, settings: SeasonSettings, views: MilestoneView[]): { earliest: ISODate; latest: ISODate } {
  const closing = views.find((v) => v.key === 'closing');
  return { earliest: onDay(year + 1, settings.earliest), latest: closing?.due.date ?? onDay(year + 1, '04-15') };
}

// ── Creating tasks for the steps that have none ─────────────────────────────────

export interface MissingTask { clientId: string; key: MilestoneKey; title: string; taskType: TaskType; dueDate: ISODate }
/** The steps among `keys` that have no task, aren't set by hand and aren't done: one task each, in step order. */
export function missingTasks(clients: { clientId: string; year: number; profile: YearEndProfile; views: MilestoneView[] }[], keys: MilestoneKey[]): MissingTask[] {
  return clients.flatMap((c) => c.views
    .filter((v) => v.key !== 'docs' && keys.includes(v.key) && v.source !== 'tasks' && v.source !== 'manual' && isLive(v.state))
    .map((v) => ({ clientId: c.clientId, key: v.key, title: v.def.taskTitle(c.profile, c.year), taskType: v.def.taskType, dueDate: v.due.date })));
}

// ── The step board and the risk chart ───────────────────────────────────────────

/** The board column a client sits in: its next step, or 'done' when every step is finished. */
export const boardColumn = (views: MilestoneView[]): MilestoneKey | 'done' => nextStep(views)?.key ?? 'done';

/** Moving a client to a later column: the steps still open before it, which become done. Empty when moving back. */
export function stepsBefore(views: MilestoneView[], target: MilestoneKey | 'done'): MilestoneKey[] {
  const order = MILESTONES.map((m) => m.key);
  const end = target === 'done' ? order.length : order.indexOf(target);
  return views.filter((v) => isLive(v.state) && order.indexOf(v.key) < end).map((v) => v.key);
}

/** A rough measure of the work left: the client's hours times the share of its steps not yet done. */
export function hoursLeft(data: YearEndData, views: MilestoneView[]): number {
  const p = progressOf(views);
  const hours = data.estHours ?? defaultHours(data.profile);
  return Math.round(hours * (1 - p.ratio) * 10) / 10;
}
