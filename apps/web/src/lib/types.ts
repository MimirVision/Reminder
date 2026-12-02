export type RepeatRule = 'daily' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export type ChecklistItem = { id: string; text: string; done: boolean };
/** 0 = none, 1 = low, 2 = medium, 3 = high. */
export type Priority = 0 | 1 | 2 | 3;

export type MemoryStatus = 'inbox' | 'active' | 'done' | 'dismissed';

export type Household = { id: string; name: string; invite_code: string };

export type Place = {
  id: string;
  household_id: string;
  name: string;
  kind: 'fixed' | 'category';
  category: string | null;
  lat: number | null;
  lon: number | null;
  radius_m: number;
  address?: string | null;
  /** A quiet place: its to-dos never ring on arrival. */
  silent?: boolean;
};

export type Suggestion = {
  kind: 'existing_place' | 'category' | 'recurring';
  place_id?: string;
  category?: string;
  recurring?: { title: string; schedule: 'interval' | 'seasonal'; interval_months?: number; window_start?: number; window_end?: number };
  label: string;
  reason: string;
  confidence: 'high' | 'medium';
};

export type Memory = {
  id: string;
  household_id: string;
  author_id: string;
  body: string;
  status: MemoryStatus;
  place_id: string | null;
  place_category: string | null;
  created_at: string;
  done_at: string | null;
  suggestion: Suggestion | null;
  suggested_at: string | null;
  due_on: string | null;
  due_time: string | null;
  repeat_rule?: RepeatRule | null;
  done_by?: string | null;
  assignee_id?: string | null; // who it is for (null = anyone)
  pinned?: boolean; // kept at the top of its list
  notes?: string | null;
  checklist?: ChecklistItem[];
  priority?: Priority;
  remind_before?: number | null; // minutes before the due time (null = at the due time)
  tags?: string[];
  place_trigger?: 'arrive' | 'leave' | 'none'; // ring at the place when you arrive (default), when you leave, or never (a quiet to-do kept there)
  duration_min?: number | null; // how long it takes, in minutes
  remind_travel?: boolean; // ring when it is time to leave for the place
  sort_order?: number | null; // your own order inside a list (null = by priority and time)
  updated_at?: string;
  pending?: boolean; // saved on this device, waiting for a connection
};

export type Media = { id: string; memory_id: string; storage_path: string; kind: 'photo' | 'voice' };

export type Member = { user_id: string; display_name: string | null };

// Keep in sync with apps/mobile/src/core/types.ts
export type MaintenanceTask = {
  id: string;
  household_id: string;
  template_key?: string | null;
  title: string;
  notes: string | null;
  zone: 'house' | 'garden' | 'other';
  schedule: 'interval' | 'seasonal';
  interval_months: number | null;
  window_start_month: number | null;
  window_end_month: number | null;
  next_due_at: string;
  due_until: string | null;
  last_done_at: string | null;
  active: boolean;
  contact_id?: string | null;
};

export type MaintenanceEvent = { id: string; done_at: string; cost_nok: number | null; note: string | null };

export type HouseProfile = {
  has_garden: boolean;
  has_wood_stove: boolean;
  has_heat_pump: boolean;
  has_balanced_ventilation: boolean;
  has_septic: boolean;
  has_well: boolean;
  has_basement: boolean;
  has_wooden_facade: boolean;
};
