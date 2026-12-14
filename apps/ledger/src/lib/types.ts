import type { ISODate } from './dates';
import type { HolidayCalendar } from './holidays';
import type { NotifySettings } from './reminders';

export type ClientStatus = 'active' | 'archived';
export type TaskStatus = 'todo' | 'in_progress' | 'waiting' | 'done' | 'cancelled';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type TaskType = 'bookkeeping' | 'vat' | 'payroll' | 'reporting' | 'annual' | 'tax' | 'follow_up' | 'other';
export type ScheduleStatus = 'active' | 'paused' | 'ended';
export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
export type IntervalUnit = 'week' | 'month';

export const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'waiting', 'done', 'cancelled'];
export const OPEN_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'waiting'];
export const PRIORITIES: Priority[] = ['urgent', 'high', 'normal', 'low'];
export const TASK_TYPES: TaskType[] = ['bookkeeping', 'vat', 'payroll', 'reporting', 'annual', 'tax', 'follow_up', 'other'];

/**
 * When an occurrence is due, relative to its period. A tagged union so accounting-specific rules (public holidays,
 * "n-th business day", authority calendars) can be added later as new kinds without touching existing schedules.
 */
export type DueRule =
  /** Day `day` of the month that is `months` months after the period's first (`from: 'start'`) or last (`from: 'end'`) month. */
  | { kind: 'month_offset'; from: 'start' | 'end'; months: number; day: number | 'last'; adjust?: Adjust }
  /** `days` days after the period's last day. */
  | { kind: 'days_after_end'; days: number; adjust?: Adjust }
  /** A weekday inside the period's first week (weekly schedules). */
  | { kind: 'weekday'; weekday: number; adjust?: Adjust };

/** What to do when the date lands on a Saturday, Sunday or (with a holiday calendar) a public holiday. */
export type Adjust = 'none' | 'next_business_day' | 'previous_business_day';

export interface Recurrence {
  unit: IntervalUnit;
  interval: number;
  /** Month (1–12) that month-based periods are aligned to: 1 gives calendar quarters/years, 7 gives a July fiscal year. */
  anchorMonth: number;
  startDate: ISODate;
  endDate: ISODate | null;
  dueRule: DueRule;
  /** Which public holidays business-day adjustment skips. Defaults to none. */
  holidays?: HolidayCalendar;
}

export interface Workspace {
  id: string;
  name: string;
  timezone: string;
  settings: WorkspaceSettings;
}

export interface WorkspaceSettings {
  displayName?: string;
  locale?: string;
  weekStartsOn?: 1;
  defaultCalendarView?: 'year' | 'month' | 'week' | 'day' | 'agenda' | 'clients';
  defaultLeadDays?: number;
  defaultReminderDays?: number;
  theme?: 'light' | 'dark' | 'system';
  /** Clients shown in the sidebar for one-click access. */
  pinnedClients?: string[];
  /** The Home dashboard: widgets in order with their sizes. Read through normalizeLayout. */
  homeLayout?: unknown;
  /** Home on a very wide screen (24 columns), arranged separately. */
  homeLayoutWide?: unknown;
  /** The Notepad widget's text. */
  homeNotes?: string;
  accent?: Accent;
  density?: 'comfortable' | 'compact';
  /** The screen Ledger opens on. */
  startPage?: 'home' | 'tasks' | 'calendar';
  /** Public holidays that business-day adjustment skips. Missing means Norway. */
  holidays?: HolidayCalendar;
  /** Checklist items every new task of a type starts with (and new schedules of that type). */
  checklistTemplates?: Partial<Record<TaskType, string[]>>;
  /** Your own views in My Tasks: a name and the list's filter as a query string. */
  savedViews?: { id: string; name: string; query: string }[];
  /** The language of the last document request email. */
  documentRequestLang?: 'nb' | 'en';
  /** When notifications arrive. Read through notifySettings. */
  notifications?: Partial<NotifySettings>;
  /** Årsoppgjør: weekly hours, earliest start and your own targets. Read through readSeasonSettings. */
  yearEnd?: unknown;
  /** What the last task import did. Read through readLastImport. */
  lastImport?: unknown;
  /** The Monday of the last week marked reviewed. */
  reviewedWeek?: string;
}

export interface ChecklistItem { id: string; text: string; done: boolean }

export interface ClientDocument {
  id: string;
  text: string;
  received: boolean;
  requestedOn?: ISODate | null;
  receivedOn?: ISODate | null;
}

export type Accent = 'cobalt' | 'violet' | 'teal' | 'amber' | 'rose' | 'graphite';

export interface Client {
  id: string;
  workspaceId: string;
  name: string;
  reference: string | null;
  status: ClientStatus;
  notes: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  /** Documents to collect from the client, and whether they have arrived. */
  documents: ClientDocument[];
  /** Organisasjonsnummer, nine digits. */
  orgNumber?: string | null;
  /** The facts last fetched from Enhetsregisteret. Read through readRegistry. */
  registry?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface Schedule {
  id: string;
  workspaceId: string;
  clientId: string;
  title: string;
  description: string;
  taskType: TaskType;
  frequency: Frequency;
  unit: IntervalUnit;
  interval: number;
  anchorMonth: number;
  dueRule: DueRule;
  startDate: ISODate;
  endDate: ISODate | null;
  /** Periods due before this date are never created automatically; they are reported for review instead. */
  generateFrom: ISODate;
  /** How many days before the due date an occurrence is created. */
  leadDays: number;
  reminderDays: number | null;
  autoGenerate: boolean;
  status: ScheduleStatus;
  defaultPriority: Priority;
  /** Items every task the schedule creates starts with, unticked. */
  checklist: ChecklistItem[];
  /** Notifications for its tasks: days before the due date. Null = the default in Settings. */
  notifyDays?: number[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface Pause {
  id: string;
  workspaceId: string;
  scheduleId: string;
  pausedFrom: ISODate;
  resumedOn: ISODate | null;
  createdAt: string;
}

export interface Occurrence {
  id: string;
  workspaceId: string;
  clientId: string;
  scheduleId: string | null;
  title: string;
  description: string;
  taskType: TaskType;
  periodKey: string | null;
  periodStart: ISODate | null;
  periodEnd: ISODate | null;
  dueDate: ISODate;
  /** The due date the schedule calculated; differs from dueDate when this one occurrence was moved. */
  scheduledDueDate: ISODate | null;
  status: TaskStatus;
  priority: Priority;
  tags: string[];
  completedAt: string | null;
  checklist: ChecklistItem[];
  /** When the task last became "waiting for client"; null unless it is waiting. */
  waitingSince: string | null;
  /** Notifications: days before the due date. Null = its schedule's, else the default in Settings. */
  notifyDays?: number[] | null;
  /** The step this task waits for (a chain: lønnsgrunnlag → lønnskjøring → A-melding). */
  afterId?: string | null;
  /** Time set aside for it in the calendar: a day and "HH:MM" start and end, or all null. */
  plannedOn?: ISODate | null;
  plannedStart?: string | null;
  plannedEnd?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReviewStatus = 'reviewed' | 'exception';

export interface Review {
  id: string;
  workspaceId: string;
  scheduleId: string;
  periodKey: string;
  status: ReviewStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  workspaceId: string;
  entity: 'occurrence' | 'schedule' | 'client' | 'review' | 'meeting';
  entityId: string;
  clientId: string | null;
  action: string;
  details: Record<string, unknown>;
  actorId: string | null;
  createdAt: string;
}

export interface GenerationRun {
  id: string;
  workspaceId: string;
  trigger: 'cron' | 'app' | 'manual';
  startedAt: string;
  finishedAt: string | null;
  created: number;
  errors: { scheduleId: string; message: string }[];
}

export interface Snapshot {
  workspace: Workspace;
  clients: Client[];
  schedules: Schedule[];
  pauses: Pause[];
  occurrences: Occurrence[];
  reviews: Review[];
  meetings: Meeting[];
  /** Årsoppgjør: each client's year-end, per regnskapsår. */
  yearEnds: YearEnd[];
  activity: Activity[];
  runs: GenerationRun[];
}

/** A client's year-end for one regnskapsår: its plan and progress. The data is read through readYearEnd (lib/yearEnd). */
export interface YearEnd {
  id: string;
  workspaceId: string;
  clientId: string;
  year: number;
  data: Record<string, unknown>;
  updatedAt: string;
}

/** A meeting: a day and a time of day (wall-clock, in the workspace's time zone), optionally with a client. */
export interface Meeting {
  id: string;
  workspaceId: string;
  clientId: string | null;
  title: string;
  date: ISODate;
  /** "HH:MM", 24-hour. */
  start: string;
  end: string;
  location: string;
  notes: string;
  /** Notifications: minutes before it starts. Null = the default in Settings. */
  notifyMinutes?: number[] | null;
  createdAt: string;
  updatedAt: string;
}

export const isOpen = (s: TaskStatus) => s === 'todo' || s === 'in_progress' || s === 'waiting';
