import { todayISO } from '../shared/lib/when';
import * as ImageManipulator from 'expo-image-manipulator';
import { uuid } from './id';
import { readJson, writeJson } from './store';
import { supabase } from './supabase';
import type { FactCategory } from '../core/facts.ts';
import type { Hit } from '../shared/lib/placeSearch';
import type { DetailFields } from '../shared/lib/details';
import type { ConditionItem, ConditionSeedItem } from '../shared/lib/condition';
import type { CaptureKey, HouseFact, HouseProfile, Household, MaintenanceEvent, MaintenanceTask, Member, Memory, Place, Suggestion } from './types';
import type { WeatherDone, WeatherMade, WeatherPlace, WeatherRule } from '../shared/lib/weather';
import type { Appliance, Contact, CostEvent, HouseCost } from '../shared/lib/register';
import { DEFAULT_PROFILE, type PrepProfile, type PrepStock } from '../shared/lib/prep';

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export async function getHousehold(): Promise<Household | null> {
  const rows = check(
    await supabase.from('household_members').select('households(id, name, invite_code)').limit(1),
  ) as unknown as { households: Household | null }[];
  return rows[0]?.households ?? null;
}

export async function createHousehold(name: string, displayName: string) {
  check(await supabase.rpc('create_household', { p_name: name, p_display_name: displayName }));
}

export async function joinHousehold(code: string, displayName: string) {
  const id = check(await supabase.rpc('join_household', { p_invite_code: code, p_display_name: displayName }));
  if (!id) throw new Error('invalid_invite');
}

export async function rotateInviteCode(householdId: string): Promise<string> {
  return check(await supabase.rpc('rotate_invite_code', { p_household_id: householdId })) as string;
}

export async function listMembers(householdId: string): Promise<Member[]> {
  return check(await supabase.from('household_members').select('user_id, display_name').eq('household_id', householdId));
}

export async function listMemories(householdId: string, statuses: Memory['status'][]): Promise<Memory[]> {
  return check(
    await supabase
      .from('memories')
      .select('*')
      .eq('household_id', householdId)
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(200),
  );
}

export async function listPlaces(householdId: string): Promise<Place[]> {
  return check(await supabase.from('places').select('*').eq('household_id', householdId).order('created_at'));
}

export async function addPlace(p: Omit<Place, 'id'>): Promise<Place> {
  return check(await supabase.from('places').insert(p).select().single()) as Place;
}

/** Rename a place, move it (a new address and spot), or make it quiet. Whatever is left out stays as it was. */
export async function updatePlace(id: string, patch: { name?: string; address?: string | null; lat?: number; lon?: number; silent?: boolean }) {
  check(await supabase.from('places').update(patch).eq('id', id));
}

export async function deletePlace(id: string) {
  check(await supabase.from('places').delete().eq('id', id));
}

export async function updatePlaceCategory(id: string, category: string | null) {
  check(await supabase.from('places').update({ category }).eq('id', id));
}

// A to-do with a place or a date is "active" (it has a reason to surface); one with neither waits in the inbox.
export const statusFor = (m: { place_id?: string | null; due_on?: string | null }): Memory['status'] => (m.place_id || m.due_on ? 'active' : 'inbox');

type Patch = Partial<Pick<Memory, 'status' | 'place_id' | 'done_at' | 'body' | 'due_on' | 'due_time' | 'repeat_rule' | 'done_by' | 'assignee_id' | 'pinned' | 'notes' | 'checklist' | 'priority' | 'remind_before' | 'tags' | 'sort_order' | 'duration_min' | 'remind_travel' | 'place_trigger'>>;

export async function updateMemory(id: string, patch: Patch) {
  check(await supabase.from('memories').update(patch).eq('id', id));
}

/** Edit text, place and date together. The status follows what the to-do now has. */
export async function updateMemoryFields(id: string, f: { body: string; place_id: string | null; due_on: string | null; due_time: string | null; repeat_rule?: Memory['repeat_rule']; assignee_id?: string | null; pinned?: boolean } & DetailFields) {
  await updateMemory(id, { ...f, due_time: f.due_on ? f.due_time : null, repeat_rule: f.due_on ? f.repeat_rule ?? null : null, status: statusFor(f) });
}

/** Ticks a to-do off. A repeating one also gets its next occurrence; that new to-do's id is returned so it can be undone. */
export async function completeMemory(id: string): Promise<string | null> {
  return (check(await supabase.rpc('complete_memory', { p_id: id })) as string | null) ?? null;
}

export async function markDone(ids: string[]) {
  for (const id of ids) await completeMemory(id);
}

export async function reopenMemory(id: string, m: { place_id: string | null; due_on: string | null }) {
  await updateMemory(id, { status: statusFor(m), done_at: null, done_by: null });
}

/** Deleting is a soft delete so it can be undone. Old dismissed to-dos are purged after 30 days. */
export async function softDelete(id: string) {
  await updateMemory(id, { status: 'dismissed' });
}

/** Brings a deleted to-do back (it goes where it belongs: the list with a place or date, otherwise the inbox). */
export async function restoreMemoryRow(id: string, m: { place_id: string | null; due_on: string | null }) {
  await updateMemory(id, { status: statusFor(m), done_at: null });
}

export async function purgeDismissed(householdId: string, olderThanDays = 30) {
  const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString();
  await supabase.from('memories').delete().eq('household_id', householdId).eq('status', 'dismissed').lt('updated_at', cutoff);
}

export async function deleteMemory(id: string) {
  check(await supabase.from('memories').delete().eq('id', id));
}

export async function getMemory(id: string): Promise<Memory | null> {
  const res = await supabase.from('memories').select('*').eq('id', id).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return (res.data as Memory | null) ?? null;
}

export async function listDoneSince(householdId: string, days = 7): Promise<Pick<Memory, 'id' | 'done_at' | 'done_by' | 'author_id'>[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  return check(await supabase.from('memories').select('id, done_at, done_by, author_id').eq('household_id', householdId).eq('status', 'done').gte('done_at', since).limit(500));
}

let channelCount = 0;

/** Live updates: calls onChange when anything in this household's to-dos or places changes (the partner added something). */
export function subscribeHousehold(householdId: string, onChange: () => void): () => void {
  const ch = supabase
    .channel(`hm-${householdId}-${++channelCount}`) // each subscriber needs its own channel: supabase-js reuses a topic that is already subscribed
    .on('postgres_changes', { event: '*', schema: 'public', table: 'memories', filter: `household_id=eq.${householdId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'places', filter: `household_id=eq.${householdId}` }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(ch); };
}

export type NewMemory = {
  id: string; // client-generated so offline retries are idempotent
  household_id: string;
  body: string;
  place_id: string | null;
  due_on?: string | null;
  due_time?: string | null;
  repeat_rule?: Memory['repeat_rule'];
  assignee_id?: string | null;
  pinned?: boolean;
  notes?: string | null;
  checklist?: Memory['checklist'];
  priority?: Memory['priority'];
  remind_before?: number | null;
  tags?: string[];
  duration_min?: number | null;
  remind_travel?: boolean;
  place_trigger?: 'arrive' | 'leave' | 'none';
  capture_lat: number | null;
  capture_lon: number | null;
};

export async function insertMemory(m: NewMemory, basicOnly = false) {
  if (basicOnly) return insertBasic(m);
  // Details are only sent when used, so it works before the database upgrades (0011, 0013) are run.
  const { assignee_id, pinned, notes, checklist, priority, remind_before, tags, duration_min, remind_travel, place_trigger, ...base } = m;
  const row = {
    ...base, ...(assignee_id ? { assignee_id } : {}), ...(pinned ? { pinned } : {}),
    ...(notes ? { notes } : {}), ...(checklist?.length ? { checklist } : {}), ...(priority ? { priority } : {}), ...(tags?.length ? { tags } : {}), ...(duration_min != null ? { duration_min } : {}), ...(remind_travel ? { remind_travel: true } : {}), ...(place_trigger === 'leave' ? { place_trigger: 'leave' as const } : {}), ...(remind_before != null && m.due_on ? { remind_before } : {}), due_time: m.due_on ? m.due_time ?? null : null, repeat_rule: m.due_on ? m.repeat_rule ?? null : null, status: statusFor(m),
  };
  const res = await supabase.from('memories').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
  if (res.error) throw new Error(res.error.message);
}

/** Only text, place, date, time and repeat: works on any version of the database. */
async function insertBasic(m: NewMemory) {
  const { id, household_id, body, place_id, due_on, due_time, repeat_rule, capture_lat, capture_lon } = m;
  const row = { id, household_id, body, place_id: place_id ?? null, due_on: due_on ?? null, due_time: due_on ? due_time ?? null : null, repeat_rule: due_on ? repeat_rule ?? null : null, capture_lat, capture_lon, status: statusFor(m) };
  const res = await supabase.from('memories').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
  if (res.error) throw new Error(res.error.message);
}

/** Null when the database has every column the app uses; otherwise the server's complaint (the upgrade script has not been run). */
export async function schemaProblem(): Promise<string | null> {
  const { error } = await supabase.from('memories').select('tags, sort_order, duration_min, remind_travel, place_trigger, notes, checklist, priority, remind_before, assignee_id, pinned').limit(1);
  return error && /column|schema cache|does not exist/i.test(error.message) ? error.message : null;
}

/** Where a to-do goes, as chosen in the add screen. */
export type Where =
  | { kind: 'none' }
  | { kind: 'place'; placeId: string }
  | { kind: 'category'; category: string; name: string }
  | { kind: 'hit'; hit: Hit; kindOfShop: string | null };

/** Turns the choice into a place id, reusing a saved place when there is one (no duplicates). */
export async function resolveWhere(householdId: string, where: Where, places: Place[], find: (places: Place[], hit: Hit) => Place | null): Promise<string | null> {
  if (where.kind === 'none') return null;
  if (where.kind === 'place') return where.placeId;
  if (where.kind === 'category') {
    const have = places.find((p) => p.kind === 'category' && p.category === where.category);
    if (have) return have.id;
    return (await addPlace({ household_id: householdId, name: where.name, kind: 'category', category: where.category, lat: null, lon: null, radius_m: 150 })).id;
  }
  const have = find(places, where.hit);
  if (have) return have.id;
  return (await addPlace({
    household_id: householdId, name: where.hit.name, kind: 'fixed', category: where.kindOfShop ?? where.hit.category,
    lat: where.hit.lat, lon: where.hit.lon, radius_m: where.hit.isAddress ? 150 : 200, address: where.hit.address || null,
  })).id;
}

export async function uploadPhoto(householdId: string, memoryId: string, uri: string) {
  const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1600 } }], {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const bytes = await (await fetch(small.uri)).arrayBuffer();
  const path = `${householdId}/${memoryId}/${Date.now()}.jpg`;
  const up = await supabase.storage.from('media').upload(path, bytes, { contentType: 'image/jpeg' });
  if (up.error) throw new Error(up.error.message);
  check(await supabase.from('media').insert({ memory_id: memoryId, household_id: householdId, kind: 'photo', storage_path: path }));
}

export async function listPhotoUrls(memoryIds: string[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  if (memoryIds.length === 0) return out;
  const media: { memory_id: string; storage_path: string }[] = check(
    await supabase.from('media').select('memory_id, storage_path').in('memory_id', memoryIds).eq('kind', 'photo'),
  );
  if (media.length === 0) return out;
  // Links last an hour; keep them for 50 minutes so every refresh does not sign every photo again.
  const now = Date.now();
  const need = media.filter((m) => (urlCache.get(m.storage_path)?.exp ?? 0) <= now).map((m) => m.storage_path);
  if (need.length > 0) {
    const signed = await supabase.storage.from('media').createSignedUrls(need, 3600);
    if (signed.error) throw new Error(signed.error.message);
    for (const s of signed.data) if (s.signedUrl) urlCache.set(s.path ?? '', { url: s.signedUrl, exp: now + 50 * 60_000 });
  }
  for (const m of media) {
    const u = urlCache.get(m.storage_path)?.url;
    if (u) (out[m.memory_id] ??= []).push(u);
  }
  return out;
}
const urlCache = new Map<string, { url: string; exp: number }>();

export async function listCaptureKeys(): Promise<CaptureKey[]> {
  return check(await supabase.from('capture_keys').select('id, label, created_at, last_used_at').order('created_at'));
}

export async function createCaptureKey(householdId: string, label: string): Promise<string> {
  return check(await supabase.rpc('create_capture_key', { p_household_id: householdId, p_label: label })) as string;
}

export async function deleteCaptureKey(id: string) {
  check(await supabase.from('capture_keys').delete().eq('id', id));
}

export async function updatePlaceRadius(id: string, radius: number) {
  check(await supabase.from('places').update({ radius_m: radius }).eq('id', id));
}

export async function listTasks(householdId: string): Promise<MaintenanceTask[]> {
  return check(await supabase.from('maintenance_tasks').select('*').eq('household_id', householdId).eq('active', true));
}

export async function seedHouseTemplate(householdId: string, profile: HouseProfile): Promise<number> {
  return check(await supabase.rpc('seed_house_template', { p_household_id: householdId, p_profile: profile })) as number;
}

export async function completeTask(id: string, opts: { cost?: number | null; note?: string; doneAt?: string }) {
  check(
    await supabase.rpc('complete_maintenance', {
      p_task_id: id, p_done_at: opts.doneAt ?? todayISO(),
      p_cost: opts.cost ?? null, p_note: opts.note ?? null,
    }),
  );
}

export async function listTaskEvents(taskId: string): Promise<MaintenanceEvent[]> {
  return check(
    await supabase.from('maintenance_events').select('id, done_at, cost_nok, note').eq('task_id', taskId).order('done_at', { ascending: false }).limit(20),
  );
}

export async function retireTask(id: string) {
  check(await supabase.from('maintenance_tasks').update({ active: false }).eq('id', id));
}

// AI place suggestion (edge function `suggest`). Resolves to null when the feature is not set up or nothing fits.
export async function requestSuggestion(memoryId: string): Promise<{ suggestion: Suggestion | null; unavailable: boolean }> {
  const { data, error } = await supabase.functions.invoke('suggest', { body: { memory_id: memoryId } });
  if (error) return { suggestion: null, unavailable: true };
  return { suggestion: ((data as { suggestion?: Suggestion | null } | null)?.suggestion) ?? null, unavailable: false };
}

export async function acceptSuggestion(memoryId: string, householdId: string, s: Suggestion) {
  if (s.kind === 'recurring' && s.recurring) {
    // Turn the to-do into a recurring house task, and retire the to-do.
    await addTask({
      householdId, title: s.recurring.title, schedule: s.recurring.schedule,
      intervalMonths: s.recurring.interval_months, windowStart: s.recurring.window_start, windowEnd: s.recurring.window_end,
    });
    check(await supabase.from('memories').update({ status: 'dismissed', suggestion: null }).eq('id', memoryId));
    return;
  }
  let placeId = s.place_id;
  if (s.kind === 'category' && s.category) {
    const row = check(
      await supabase.from('places').insert({ household_id: householdId, name: s.label, kind: 'category', category: s.category, radius_m: 150 }).select('id').single(),
    ) as { id: string };
    placeId = row.id;
  }
  if (!placeId) throw new Error('No place to attach');
  check(await supabase.from('memories').update({ place_id: placeId, status: 'active', suggestion: null }).eq('id', memoryId));
}

export async function dismissSuggestion(memoryId: string) {
  check(await supabase.from('memories').update({ suggestion: null }).eq('id', memoryId));
}

// Facts are cached on the device so the emergency card works offline.
const FACTS_CACHE = 'hm.facts';

export async function listFacts(householdId: string): Promise<HouseFact[]> {
  try {
    const rows = check(await supabase.from('house_facts').select('id, household_id, title, value, category, surface_at').eq('household_id', householdId)) as HouseFact[];
    writeJson(FACTS_CACHE, rows);
    return rows;
  } catch {
    return readJson<HouseFact[]>(FACTS_CACHE, []);
  }
}

export async function addFact(f: { household_id: string; title: string; value: string; category: FactCategory; surface_at: string[] }) {
  check(await supabase.from('house_facts').insert(f));
}

export async function deleteFact(id: string) {
  check(await supabase.from('house_facts').delete().eq('id', id));
}

export async function addTask(t: {
  householdId: string; title: string; notes?: string; schedule: 'interval' | 'seasonal';
  intervalMonths?: number; windowStart?: number; windowEnd?: number; lastDone?: string | null;
}) {
  check(
    await supabase.rpc('add_maintenance_task', {
      p_household_id: t.householdId, p_title: t.title, p_notes: t.notes ?? null, p_schedule: t.schedule,
      p_interval_months: t.intervalMonths ?? null, p_ws: t.windowStart ?? null, p_we: t.windowEnd ?? null,
      p_last_done: t.lastDone ?? null,
    }),
  );
}

// Photo of a label, tin, receipt or warranty: upload, then let the AI turn it into a fact to confirm.
export type LabelFact = { title: string; value: string; category: FactCategory; surface_at: string[] };

export async function readLabel(householdId: string, uri: string, lang: 'en' | 'nb'): Promise<LabelFact> {
  const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1800 } }], { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG });
  const bytes = await (await fetch(small.uri)).arrayBuffer();
  const path = `${householdId}/labels/${Date.now()}-${Math.random().toString(16).slice(2)}.jpg`;
  const up = await supabase.storage.from('media').upload(path, bytes, { contentType: 'image/jpeg' });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await supabase.functions.invoke('read-label', { body: { path, lang } });
  if (error) {
    let code = '';
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    throw new Error(`label:${['not_configured', 'too_large', 'unreadable'].includes(code) ? code : 'failed'}`);
  }
  return (data as { fact: LabelFact }).fact;
}


/** "Smart add": the AI reads free text into a list of to-dos. `unavailable` when the function is not set up (the caller falls back to the on-phone reader). */
let aiProbe: Promise<boolean> | null = null;
/** True when the AI reader is set up on the server (asked once per launch; the button is only offered when it will work). */
export function aiAvailable(): Promise<boolean> {
  aiProbe ??= (async () => {
    try { const { error } = await supabase.functions.invoke('parse-tasks', { body: { probe: true } }); return !error; } catch { return false; }
  })();
  return aiProbe;
}

export async function parseTasksAI(householdId: string, text: string, lang: 'en' | 'nb', partner: string | null): Promise<{ tasks: import('../shared/lib/quickAdd').ParsedTask[] | null; error: 'unavailable' | 'limit' | 'failed' | null }> {
  const d = new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const { data, error } = await supabase.functions.invoke('parse-tasks', { body: { household_id: householdId, text, lang, today: iso, partner } });
  if (error) {
    let code = '';
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    return { tasks: null, error: code === 'limit' ? 'limit' : code === 'not_configured' || /not found|404|Failed to send/i.test(String(error.message)) ? 'unavailable' : 'failed' };
  }
  return { tasks: (data as { tasks?: import('../shared/lib/quickAdd').ParsedTask[] } | null)?.tasks ?? [], error: null };
}


// Deleting your account: first the photos and files of any household you are alone in, then the database rows and the login.
async function removeHouseholdFiles(householdId: string) {
  const bucket = supabase.storage.from('media');
  const paths: string[] = [];
  const top = await bucket.list(householdId, { limit: 1000 });
  for (const e of top.data ?? []) {
    if (e.id) { paths.push(`${householdId}/${e.name}`); continue; }
    const sub = await bucket.list(`${householdId}/${e.name}`, { limit: 1000 });
    for (const f of sub.data ?? []) if (f.id) paths.push(`${householdId}/${e.name}/${f.name}`);
  }
  for (let i = 0; i < paths.length; i += 100) await bucket.remove(paths.slice(i, i + 100));
}

export async function deleteMyAccount(householdId: string | null) {
  if (householdId) {
    const members = await listMembers(householdId);
    if (members.length <= 1) await removeHouseholdFiles(householdId).catch(() => {});
  }
  check(await supabase.rpc('delete_my_account'));
  await supabase.auth.signOut().catch(() => {});
}

// ---- Condition report (House > Report): findings kept apart from the to-do list ----
export async function listConditionItems(householdId: string): Promise<ConditionItem[]> {
  return check(await supabase.from('condition_items').select('*').eq('household_id', householdId).limit(500));
}

/** Adds the findings of a report once (running it again changes nothing: the key identifies each one). */
export async function seedConditionItems(householdId: string, items: ConditionSeedItem[], source: string): Promise<void> {
  const rows = items.map((i) => ({
    household_id: householdId, source, source_key: `${source}/${i.key}`, area: i.area, part: i.part, tg: i.tg, when_kind: i.when, what: i.what, action: i.action,
    cost_min: i.cost_min ?? null, cost_max: i.cost_max ?? null, page: i.page ?? null,
  }));
  check(await supabase.from('condition_items').upsert(rows, { onConflict: 'household_id,source_key', ignoreDuplicates: true }));
}

export async function updateConditionItem(id: string, patch: Partial<Pick<ConditionItem, 'status' | 'notes' | 'memory_id'>>): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const done = patch.status === 'done';
  check(await supabase.from('condition_items').update({ ...patch, ...(patch.status ? { done_at: done ? new Date().toISOString() : null, done_by: done ? data.user?.id ?? null : null } : {}) }).eq('id', id));
}

/** Saves a new manual order (see shared/lib/order). */
export async function setOrder(updates: { id: string; sort_order: number }[]) {
  for (const u of updates) await updateMemory(u.id, { sort_order: u.sort_order });
}

// Tilstandsrapport import: upload the PDF to the private bucket, then ask the edge function to read it.
export async function importReport(householdId: string, uri: string): Promise<import('../shared/lib/report').ReportSummary> {
  const bytes = await (await fetch(uri)).arrayBuffer();
  const path = `${householdId}/reports/${uuid()}.pdf`;
  const up = await supabase.storage.from('media').upload(path, bytes, { contentType: 'application/pdf' });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await supabase.functions.invoke('import-report', { body: { path } });
  if (error) {
    let code = '';
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    throw new Error(`report:${['not_configured', 'too_large', 'incomplete', 'unreadable', 'limit'].includes(code) ? (code === 'unreadable' ? 'incomplete' : code) : 'failed'}`);
  }
  return (data as { report: import('../shared/lib/report').ReportSummary }).report;
}

// ---- Weather reminders -------------------------------------------------------------------------------------------------------
const toRule = (r: Record<string, unknown>): WeatherRule => ({ ...(r as unknown as WeatherRule), threshold: r.threshold == null ? null : Number(r.threshold), items: Array.isArray(r.items) ? (r.items as string[]) : [], quiet_days: (r.quiet_days as number[] | null) ?? [] });

export async function listWeatherRules(householdId: string): Promise<WeatherRule[]> {
  return check(await supabase.from('weather_rules').select('*').eq('household_id', householdId).order('created_at', { ascending: true }).limit(50)).map((r: Record<string, unknown>) => toRule(r));
}

export async function saveWeatherRule(householdId: string, rule: Omit<WeatherRule, 'id' | 'household_id'> & { id?: string }): Promise<void> {
  const { id, ...rest } = rule;
  const row: Record<string, unknown> = { ...rest, household_id: householdId };
  // Columns added by migration 0022 are only sent when used, so rules still save before upgrade.sql has been run again.
  if (!id) { if (row.owner_id == null) delete row.owner_id; if (row.lead !== 'hours_before') delete row.lead_hours; if (row.place_id == null) delete row.place_id; if (row.make_todos !== false) delete row.make_todos; }
  check(id ? await supabase.from('weather_rules').update(row).eq('id', id) : await supabase.from('weather_rules').insert(row));
}

export async function deleteWeatherRule(id: string): Promise<void> {
  check(await supabase.from('weather_rules').delete().eq('id', id));
}

/** What has been ticked off for days from `fromDate` on (older ones are of no use). */
export async function listWeatherDone(householdId: string, fromDate: string): Promise<WeatherDone[]> {
  return check(await supabase.from('weather_done').select('rule_id, for_date, items').eq('household_id', householdId).gte('for_date', fromDate).limit(200))
    .map((r: Record<string, unknown>) => ({ rule_id: r.rule_id as string, for_date: r.for_date as string, items: Array.isArray(r.items) ? (r.items as string[]) : [] }));
}

export async function setWeatherDone(householdId: string, ruleId: string, forDate: string, items: string[]): Promise<void> {
  check(await supabase.from('weather_done').upsert({ rule_id: ruleId, household_id: householdId, for_date: forDate, items, updated_at: new Date().toISOString() }, { onConflict: 'rule_id,for_date' }));
}

// ---- House register: appliances, tradespeople, cost log ------------------------------------------------------------------------
export async function listContacts(householdId: string): Promise<Contact[]> {
  return check(await supabase.from('contacts').select('*').eq('household_id', householdId).order('name', { ascending: true }).limit(300));
}
export async function saveContact(householdId: string, c: Omit<Contact, 'id' | 'household_id'> & { id?: string }): Promise<void> {
  const { id, ...rest } = c;
  check(id ? await supabase.from('contacts').update(rest).eq('id', id) : await supabase.from('contacts').insert({ ...rest, household_id: householdId }));
}
export async function deleteContact(id: string): Promise<void> {
  check(await supabase.from('contacts').delete().eq('id', id));
}

export async function listAppliances(householdId: string): Promise<Appliance[]> {
  return check(await supabase.from('appliances').select('*').eq('household_id', householdId).limit(500)).map((r: Appliance) => ({ ...r, price_nok: r.price_nok == null ? null : Number(r.price_nok) }));
}
export async function saveAppliance(householdId: string, a: Omit<Appliance, 'id' | 'household_id' | 'created_at'> & { id?: string }): Promise<void> {
  const { id, ...rest } = a;
  check(id ? await supabase.from('appliances').update(rest).eq('id', id) : await supabase.from('appliances').insert({ ...rest, household_id: householdId }));
}
export async function deleteAppliance(id: string): Promise<void> {
  check(await supabase.from('appliances').delete().eq('id', id));
}

export async function listHouseCosts(householdId: string): Promise<HouseCost[]> {
  return check(await supabase.from('house_costs').select('*').eq('household_id', householdId).order('spent_on', { ascending: false }).limit(1000)).map((r: HouseCost) => ({ ...r, amount_nok: Number(r.amount_nok) }));
}
export async function addHouseCost(householdId: string, c: Pick<HouseCost, 'title' | 'amount_nok' | 'spent_on'> & Partial<Pick<HouseCost, 'contact_id' | 'appliance_id' | 'task_id' | 'item_id' | 'notes'>>): Promise<void> {
  check(await supabase.from('house_costs').insert({ ...c, household_id: householdId }));
}
export async function deleteHouseCost(id: string): Promise<void> {
  check(await supabase.from('house_costs').delete().eq('id', id));
}
/** The costs written down when finishing recurring jobs, over all jobs. */
export async function listCostEvents(householdId: string): Promise<CostEvent[]> {
  return check(await supabase.from('maintenance_events').select('id, task_id, done_at, cost_nok, note').eq('household_id', householdId).not('cost_nok', 'is', null).order('done_at', { ascending: false }).limit(1000));
}
export async function setTaskContact(taskId: string, contactId: string | null): Promise<void> {
  check(await supabase.from('maintenance_tasks').update({ contact_id: contactId }).eq('id', taskId));
}
export async function setItemContact(itemId: string, contactId: string | null): Promise<void> {
  check(await supabase.from('condition_items').update({ contact_id: contactId }).eq('id', itemId));
}

// ---- Weather places (Home and others) --------------------------------------------------------------------------------------
export async function listWeatherPlaces(householdId: string): Promise<WeatherPlace[]> {
  return check(await supabase.from('weather_places').select('*').eq('household_id', householdId).order('created_at', { ascending: true }).limit(20));
}
export async function saveWeatherPlace(householdId: string, p: Omit<WeatherPlace, 'id' | 'household_id'> & { id?: string }): Promise<void> {
  const { id, ...rest } = p;
  check(id ? await supabase.from('weather_places').update(rest).eq('id', id) : await supabase.from('weather_places').insert({ ...rest, household_id: householdId }));
}
export async function deleteWeatherPlace(id: string): Promise<void> {
  check(await supabase.from('weather_places').delete().eq('id', id));
}

// ---- Weather to-dos --------------------------------------------------------------------------------------------------------------
export async function listWeatherMade(householdId: string, fromDate: string): Promise<WeatherMade[]> {
  return check(await supabase.from('weather_made').select('rule_id, for_date, memory_ids').eq('household_id', householdId).gte('for_date', fromDate).limit(200))
    .map((r: Record<string, unknown>) => ({ rule_id: r.rule_id as string, for_date: r.for_date as string, memory_ids: Array.isArray(r.memory_ids) ? (r.memory_ids as string[]) : [] }));
}

/** Claims the right to make the to-dos of one alert. True: it is yours to make. False: the other phone (or an earlier run) already has. */
export async function claimWeatherMade(householdId: string, ruleId: string, forDate: string, memoryIds: string[]): Promise<boolean> {
  const { error } = await supabase.from('weather_made').insert({ rule_id: ruleId, household_id: householdId, for_date: forDate, memory_ids: memoryIds });
  if (!error) return true;
  if (/duplicate key|23505/.test(`${error.message} ${(error as { code?: string }).code ?? ''}`)) return false;
  throw new Error(error.message);
}

export async function listMemoryStatuses(ids: string[]): Promise<{ id: string; body: string; status: string }[]> {
  if (ids.length === 0) return [];
  return check(await supabase.from('memories').select('id, body, status').in('id', ids).limit(200));
}

/** Gives a claim back (the to-dos could not be made), so the next load tries again. */
export async function releaseWeatherMade(ruleId: string, forDate: string): Promise<void> {
  await supabase.from('weather_made').delete().eq('rule_id', ruleId).eq('for_date', forDate);
}

// ---- Beredskap (preparedness) --------------------------------------------------------------------------------------------------
export async function getPrepSettings(householdId: string): Promise<PrepProfile> {
  const rows: Record<string, unknown>[] = check(await supabase.from('prep_settings').select('*').eq('household_id', householdId).limit(1));
  const r = rows[0];
  if (!r) return { ...DEFAULT_PROFILE };
  return { ...DEFAULT_PROFILE, ...(r as unknown as PrepProfile), overrides: (r.overrides as Record<string, number> | null) ?? {} };
}
export async function savePrepSettings(householdId: string, p: PrepProfile): Promise<void> {
  check(await supabase.from('prep_settings').upsert({ household_id: householdId, ...p }, { onConflict: 'household_id' }));
}
export async function listPrepStock(householdId: string): Promise<PrepStock[]> {
  return check(await supabase.from('prep_stock').select('*').eq('household_id', householdId).limit(1000)).map((r: PrepStock) => ({ ...r, qty: Number(r.qty) }));
}
export async function savePrepStock(householdId: string, s: Omit<PrepStock, 'id' | 'household_id'> & { id?: string }): Promise<void> {
  const { id, ...rest } = s;
  check(id ? await supabase.from('prep_stock').update(rest).eq('id', id) : await supabase.from('prep_stock').insert({ ...rest, household_id: householdId }));
}
export async function deletePrepStock(id: string): Promise<void> {
  check(await supabase.from('prep_stock').delete().eq('id', id));
}
