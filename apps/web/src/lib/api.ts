import { todayISO } from './when';
import { supabase } from './supabase';
import type { Fact, FactCategory } from './facts';
import type { ReportSummary } from './report';
import type { ConditionItem, ConditionSeedItem } from './condition.ts';
import type { Hit } from './placeSearch';
import { enqueue, flushQueue, isNetworkError, pendingFor, type KV, type QueuedTodo } from './outbox.ts';
import type { DetailFields } from './details.ts';
import type { HouseProfile, Household, MaintenanceEvent, MaintenanceTask, Media, Member, Memory, MemoryStatus, Place, RepeatRule, Suggestion } from './types';
import type { WeatherDone, WeatherMade, WeatherPlace, WeatherRule } from './weather';
import type { Appliance, Contact, CostEvent, HouseCost } from './register';
import { DEFAULT_PROFILE, type PrepProfile, type PrepStock } from './prep';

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

// localStorage that never throws (private windows, blocked storage).
export const safeKV: KV = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
const cacheKey = (householdId: string) => `hm.cache.open.${householdId}`;

/** The last open list we saw, for opening the app without a connection. */
export function cachedOpenMemories(householdId: string): Memory[] {
  try { const v = JSON.parse(safeKV.getItem(cacheKey(householdId)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export async function listMemories(householdId: string, statuses: MemoryStatus[]): Promise<Memory[]> {
  const list: Memory[] = check(
    await supabase
      .from('memories')
      .select('*')
      .eq('household_id', householdId)
      .in('status', statuses)
      .order('created_at', { ascending: false })
      .limit(200)
      .retry(false), // fail fast when offline (the default retries for several seconds), the list then comes from the device
  );
  if (statuses.includes('active') || statuses.includes('inbox')) safeKV.setItem(cacheKey(householdId), JSON.stringify(list.slice(0, 100)));
  return list;
}

/** Finished to-dos from the last few days, for the weekly recap. */
export async function listDoneSince(householdId: string, days = 7): Promise<Pick<Memory, 'id' | 'done_at' | 'done_by' | 'author_id'>[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  return check(await supabase.from('memories').select('id, done_at, done_by, author_id').eq('household_id', householdId).eq('status', 'done').gte('done_at', since).limit(500));
}

/** The latest finished to-dos, for the activity panel on a wide screen. */
export async function listRecentDone(householdId: string, limit = 14): Promise<Pick<Memory, 'id' | 'body' | 'done_at' | 'done_by' | 'author_id'>[]> {
  return check(await supabase.from('memories').select('id, body, done_at, done_by, author_id').eq('household_id', householdId).eq('status', 'done').not('done_at', 'is', null).order('done_at', { ascending: false }).limit(limit));
}

export type NewMemory = {
  id?: string;
  household_id: string;
  body: string;
  place_id?: string | null;
  place_category?: string | null;
  due_on?: string | null;
  due_time?: string | null;
  repeat_rule?: RepeatRule | null;
  assignee_id?: string | null;
  pinned?: boolean;
  notes?: string | null;
  checklist?: Memory['checklist'];
  priority?: Memory['priority'];
  tags?: string[];
  duration_min?: number | null;
  remind_travel?: boolean;
  place_trigger?: 'arrive' | 'leave' | 'none';
  remind_before?: number | null;
  capture_lat?: number | null;
  capture_lon?: number | null;
  capture_accuracy_m?: number | null;
};

// A to-do with a place or a date is "active" (it has a reason to surface); one with neither waits in the inbox.
export const statusFor = (m: { place_id?: string | null; place_category?: string | null; due_on?: string | null }): MemoryStatus =>
  m.place_id || m.place_category || m.due_on ? 'active' : 'inbox';

const toRow = (m: NewMemory & { id: string }) => ({
  ...m, due_time: m.due_on ? m.due_time ?? null : null, repeat_rule: m.due_on ? m.repeat_rule ?? null : null, status: statusFor(m),
});

/** The to-do as it shows on this device while it waits to be sent. */
export function queuedToMemory(q: QueuedTodo): Memory {
  return {
    id: q.id, household_id: q.household_id, author_id: q.author_id, body: q.body, status: q.due_on || q.place_id ? 'active' : 'inbox',
    place_id: q.place_id, place_category: null, created_at: q.created_at, done_at: null, suggestion: null, suggested_at: new Date().toISOString(),
    due_on: q.due_on, due_time: q.due_on ? q.due_time : null, repeat_rule: (q.repeat_rule as RepeatRule | null) ?? null, assignee_id: q.assignee_id ?? null, pinned: !!q.pinned, notes: q.notes ?? null, checklist: (q.checklist as Memory['checklist']) ?? [], priority: (q.priority as Memory['priority']) ?? 0, remind_before: q.remind_before ?? null, tags: q.tags ?? [], duration_min: q.duration_min ?? null, remind_travel: !!q.remind_travel, place_trigger: q.place_trigger === 'leave' ? 'leave' : 'arrive', pending: true,
  };
}

/** Saves a to-do. Without a connection it is kept on the device and sent later (see flushOutbox); the result then has `pending: true`. */
export async function addMemory(m: NewMemory): Promise<Memory> {
  const row = toRow({ ...m, id: m.id ?? crypto.randomUUID() });
  try {
    return check(await supabase.from('memories').insert(row).select().single());
  } catch (e) {
    if (!isNetworkError(e, navigator.onLine)) throw e;
    const { data } = await supabase.auth.getSession();
    const q: QueuedTodo = {
      id: row.id, household_id: m.household_id, body: m.body, place_id: m.place_id ?? null, due_on: row.due_on ?? null, due_time: row.due_time,
      repeat_rule: row.repeat_rule, assignee_id: m.assignee_id ?? null, pinned: !!m.pinned, ...(m.notes ? { notes: m.notes } : {}), ...(m.checklist?.length ? { checklist: m.checklist } : {}), ...(m.priority ? { priority: m.priority } : {}), ...(m.remind_before != null ? { remind_before: m.remind_before } : {}), ...(m.tags?.length ? { tags: m.tags } : {}), ...(m.duration_min != null ? { duration_min: m.duration_min } : {}), ...(m.remind_travel ? { remind_travel: true } : {}), ...(m.place_trigger === 'leave' ? { place_trigger: 'leave' as const } : {}), author_id: data.session?.user.id ?? '', created_at: new Date().toISOString(),
    };
    enqueue(safeKV, q);
    return queuedToMemory(q);
  }
}

export const pendingTodos = (householdId: string): Memory[] => pendingFor(safeKV, householdId).map(queuedToMemory);

/** Sends whatever was written offline. Returns the ids that reached the server. */
export async function flushOutbox(): Promise<string[]> {
  const r = await flushQueue(safeKV, async (q) => {
    const dup = (e: { message: string; code?: string }) => /duplicate key|23505/.test(e.message + e.code);
    const basic = { id: q.id, household_id: q.household_id, body: q.body, place_id: q.place_id, due_on: q.due_on, due_time: q.due_time, repeat_rule: q.repeat_rule as RepeatRule | null };
    const first = await supabase.from('memories').insert(toRow({
      id: q.id, household_id: q.household_id, body: q.body, place_id: q.place_id, due_on: q.due_on, due_time: q.due_time, repeat_rule: q.repeat_rule as RepeatRule | null,
      ...(q.assignee_id ? { assignee_id: q.assignee_id } : {}), ...(q.pinned ? { pinned: true } : {}),
      ...(q.notes ? { notes: q.notes } : {}), ...(q.checklist?.length ? { checklist: q.checklist } : {}), ...(q.priority ? { priority: q.priority as Memory["priority"] } : {}), ...(q.remind_before != null ? { remind_before: q.remind_before } : {}), ...(q.tags?.length ? { tags: q.tags } : {}), ...(q.duration_min != null ? { duration_min: q.duration_min } : {}), ...(q.remind_travel ? { remind_travel: true } : {}), ...(q.place_trigger === 'leave' ? { place_trigger: 'leave' as const } : {}), // only sent when used, so it works before the 0011 upgrade is run
    }));
    const error = first.error;
    if (error && !dup(error)) {
      // Refused (most often: the database upgrade has not been run, so a newer extra has no column): save the basics instead of dropping it.
      if (isNetworkError(error, true) || !/column|schema cache|does not exist/i.test(error.message)) throw new Error(error.message);
      const retry = await supabase.from('memories').insert(toRow(basic));
      if (retry.error && !dup(retry.error)) throw new Error(retry.error.message);
    }
  }, navigator.onLine);
  return r.sent;
}

type Patch = Partial<Pick<Memory, 'body' | 'status' | 'place_id' | 'place_category' | 'done_at' | 'due_on' | 'due_time' | 'repeat_rule' | 'done_by' | 'assignee_id' | 'pinned' | 'notes' | 'checklist' | 'priority' | 'remind_before' | 'tags' | 'sort_order' | 'duration_min' | 'remind_travel' | 'place_trigger'>>;

export async function updateMemory(id: string, patch: Patch) {
  check(await supabase.from('memories').update(patch).eq('id', id));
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

/** Saves a new manual order (see lib/order). */
export async function setOrder(updates: { id: string; sort_order: number }[]) {
  for (const u of updates) await updateMemory(u.id, { sort_order: u.sort_order });
}

/** Edit text, place and date together. The status follows what the to-do now has. */
export async function updateMemoryFields(id: string, f: { body: string; place_id: string | null; due_on: string | null; due_time: string | null; repeat_rule?: RepeatRule | null; assignee_id?: string | null; pinned?: boolean } & DetailFields) {
  await updateMemory(id, { ...f, due_time: f.due_on ? f.due_time : null, repeat_rule: f.due_on ? f.repeat_rule ?? null : null, status: statusFor(f) });
}

/** Ticks a to-do off (and, for a repeating one, creates the next occurrence). Returns the next occurrence's id, if any. */
export async function markDone(id: string): Promise<string | null> {
  const next = check(await supabase.rpc('complete_memory', { p_id: id })) as string | null;
  return next ?? null;
}

export async function reopen(id: string, m: { place_id: string | null; due_on: string | null }) {
  await updateMemory(id, { status: statusFor(m), done_at: null, done_by: null });
}

/** Deleting is a soft delete so it can be undone. Old dismissed to-dos are purged by purgeDismissed. */
export async function softDelete(id: string) {
  await updateMemory(id, { status: 'dismissed' });
}

export async function restoreMemory(id: string, m: { place_id: string | null; due_on: string | null }) {
  await updateMemory(id, { status: statusFor(m), done_at: null });
}

export async function purgeDismissed(householdId: string, olderThanDays = 30) {
  const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString();
  await supabase.from('memories').delete().eq('household_id', householdId).eq('status', 'dismissed').lt('updated_at', cutoff);
}

export async function deleteMemory(id: string) {
  check(await supabase.from('memories').delete().eq('id', id));
}

let channelCount = 0;

/** Live updates: calls onChange when anything in this household's to-dos or places changes (partner added something). */
export function subscribeHousehold(householdId: string, onChange: () => void): () => void {
  const ch = supabase
    .channel(`hm-${householdId}-${++channelCount}`) // each subscriber needs its own channel: supabase-js reuses a topic that is already subscribed
    .on('postgres_changes', { event: '*', schema: 'public', table: 'memories', filter: `household_id=eq.${householdId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'places', filter: `household_id=eq.${householdId}` }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(ch); };
}

export async function listPlaces(householdId: string): Promise<Place[]> {
  return check(await supabase.from('places').select('*').eq('household_id', householdId).order('created_at'));
}

export async function addPlace(p: Omit<Place, 'id'>): Promise<Place> {
  return check(await supabase.from('places').insert(p).select().single());
}

/** Where a to-do goes, as chosen in the add sheet. */
export type Where =
  | { kind: 'none' }
  | { kind: 'place'; placeId: string }
  | { kind: 'category'; category: string; name: string }
  | { kind: 'hit'; hit: Hit; kindOfShop: string | null };

/** Turns the choice into a place id, reusing a saved place when there is one (no duplicates). */
export async function resolveWhere(householdId: string, where: Where, places: Place[], find: (places: Place[], hit: Hit) => Place | null): Promise<{ placeId: string | null; created: Place | null }> {
  if (where.kind === 'none') return { placeId: null, created: null };
  if (where.kind === 'place') return { placeId: where.placeId, created: null };
  if (where.kind === 'category') {
    const have = places.find((p) => p.kind === 'category' && p.category === where.category);
    if (have) return { placeId: have.id, created: null };
    const created = await addPlace({ household_id: householdId, name: where.name, kind: 'category', category: where.category, lat: null, lon: null, radius_m: 150 });
    return { placeId: created.id, created };
  }
  const have = find(places, where.hit);
  if (have) return { placeId: have.id, created: null };
  const created = await addPlace({
    household_id: householdId, name: where.hit.name, kind: 'fixed', category: where.kindOfShop ?? where.hit.category,
    lat: where.hit.lat, lon: where.hit.lon, radius_m: where.hit.isAddress ? 150 : 200, address: where.hit.address || null,
  });
  return { placeId: created.id, created };
}

export async function updatePlaceCategory(id: string, category: string | null) {
  check(await supabase.from('places').update({ category }).eq('id', id));
}

/** How many open to-dos are kept at each place (to warn before a place is deleted: its to-dos would be left without one). */
export async function countOpenByPlace(householdId: string): Promise<Record<string, number>> {
  const rows = check(await supabase.from('memories').select('place_id').eq('household_id', householdId).in('status', ['inbox', 'active']).not('place_id', 'is', null)) as { place_id: string }[];
  const out: Record<string, number> = {};
  for (const r of rows) out[r.place_id] = (out[r.place_id] ?? 0) + 1;
  return out;
}

/** Rename a place, move it (a new address and spot), or make it quiet. Whatever is left out stays as it was. */
export async function updatePlace(id: string, patch: { name?: string; address?: string | null; lat?: number; lon?: number; silent?: boolean }) {
  check(await supabase.from('places').update(patch).eq('id', id));
}

export async function deletePlace(id: string) {
  check(await supabase.from('places').delete().eq('id', id));
}

// Photos are downscaled in the browser first: phone photos are several MB each.
async function downscale(file: File, maxSide = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process image'))), 'image/jpeg', 0.85),
  );
}

export async function uploadPhoto(householdId: string, memoryId: string, file: File) {
  const blob = await downscale(file);
  const path = `${householdId}/${memoryId}/${crypto.randomUUID()}.jpg`;
  const up = await supabase.storage.from('media').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) throw new Error(up.error.message);
  check(await supabase.from('media').insert({ memory_id: memoryId, household_id: householdId, kind: 'photo', storage_path: path }));
}

export async function listPhotoUrls(memoryIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (memoryIds.length === 0) return out;
  const media: Media[] = check(await supabase.from('media').select('*').in('memory_id', memoryIds).eq('kind', 'photo'));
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
    const url = urlCache.get(m.storage_path)?.url;
    if (url) out.set(m.memory_id, [...(out.get(m.memory_id) ?? []), url]);
  }
  return out;
}
const urlCache = new Map<string, { url: string; exp: number }>();

export type CaptureKey = { id: string; label: string; created_at: string; last_used_at: string | null };

export async function listCaptureKeys(): Promise<CaptureKey[]> {
  return check(await supabase.from('capture_keys').select('id, label, created_at, last_used_at').order('created_at'));
}

export async function createCaptureKey(householdId: string, label: string): Promise<string> {
  return check(await supabase.rpc('create_capture_key', { p_household_id: householdId, p_label: label })) as string;
}

export async function deleteCaptureKey(id: string) {
  check(await supabase.from('capture_keys').delete().eq('id', id));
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

export async function updatePlaceRadius(id: string, radius: number) {
  check(await supabase.from('places').update({ radius_m: radius }).eq('id', id));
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

export async function listFacts(householdId: string): Promise<Fact[]> {
  return check(await supabase.from('house_facts').select('id, household_id, title, value, category, surface_at').eq('household_id', householdId));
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

// Tilstandsrapport import: upload the PDF to the private bucket, then ask the edge function to read it.
export async function importReport(householdId: string, file: File): Promise<ReportSummary> {
  const path = `${householdId}/reports/${crypto.randomUUID()}.pdf`;
  const up = await supabase.storage.from('media').upload(path, file, { contentType: 'application/pdf' });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await supabase.functions.invoke('import-report', { body: { path } });
  if (error) {
    let code = '';
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    throw new Error(`report:${['not_configured', 'too_large', 'incomplete', 'unreadable', 'limit'].includes(code) ? (code === 'unreadable' ? 'incomplete' : code) : 'failed'}`);
  }
  return (data as { report: ReportSummary }).report;
}

// Reminder keys: read-only links for iPhone Shortcuts automations and the Calendar app (served by the Netlify function).
export type FeedKey = { id: string; label: string; created_at: string; last_used_at: string | null };

export async function listFeedKeys(): Promise<FeedKey[]> {
  return check(await supabase.from('feed_keys').select('id, label, created_at, last_used_at').order('created_at'));
}

export async function createFeedKey(householdId: string, label: string): Promise<string> {
  return check(await supabase.rpc('create_feed_key', { p_household_id: householdId, p_label: label })) as string;
}

export async function deleteFeedKey(id: string) {
  check(await supabase.from('feed_keys').delete().eq('id', id));
}

// The "get set up" checklist: cheap head-only counts, so nothing is downloaded.
export async function getSetupStatus(householdId: string): Promise<import('./setup').SetupStatus> {
  const has = async (table: string, col: string, filter?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = supabase.from(table).select(col, { count: 'exact', head: true });
    q = filter ? filter(q) : q;
    const { count, error } = await q;
    if (error) throw new Error(error.message);
    return (count ?? 0) > 0;
  };
  const [places, todos, calendar, emergency, reminders, members] = await Promise.all([
    has('places', 'id', (q) => q.eq('household_id', householdId)),
    has('memories', 'id', (q) => q.eq('household_id', householdId)),
    has('maintenance_tasks', 'id', (q) => q.eq('household_id', householdId).eq('active', true)),
    has('house_facts', 'id', (q) => q.eq('household_id', householdId).eq('category', 'emergency')),
    has('feed_keys', 'id'),
    supabase.from('household_members').select('user_id', { count: 'exact', head: true }).eq('household_id', householdId),
  ]);
  return { places, todos, calendar, emergency, reminders, partner: (members.count ?? 0) > 1 };
}


// Photo of a label, tin, receipt or warranty: upload, then let the AI turn it into a fact to confirm.
export type LabelFact = { title: string; value: string; category: FactCategory; surface_at: string[] };

export async function readLabel(householdId: string, file: File, lang: 'en' | 'nb'): Promise<LabelFact> {
  const blob = await downscale(file, 1800);
  const path = `${householdId}/labels/${crypto.randomUUID()}.jpg`;
  const up = await supabase.storage.from('media').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await supabase.functions.invoke('read-label', { body: { path, lang } });
  if (error) {
    let code = '';
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    throw new Error(`label:${['not_configured', 'too_large', 'unreadable', 'limit'].includes(code) ? code : 'failed'}`);
  }
  return (data as { fact: LabelFact }).fact;
}

export { notifyPartner as notifyPartnerIfSet } from './push';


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


let aiProbe: Promise<boolean> | null = null;
/** True when the AI reader is set up on the server (asked once per launch; the button is only offered when it will work). */
export function aiAvailable(): Promise<boolean> {
  aiProbe ??= (async () => {
    try { const { error } = await supabase.functions.invoke('parse-tasks', { body: { probe: true } }); return !error; } catch { return false; }
  })();
  return aiProbe;
}

/** Null when the database has every column the app uses; otherwise the server's complaint (the upgrade script has not been run). */
export async function schemaProblem(): Promise<string | null> {
  const { error } = await supabase.from('memories').select('tags, sort_order, duration_min, remind_travel, place_trigger, notes, checklist, priority, remind_before, assignee_id, pinned').limit(1);
  return error && /column|schema cache|does not exist/i.test(error.message) ? error.message : null;
}

/** "Smart add": the AI reads free text into a list of to-dos. `unavailable` when the function is not set up (the caller falls back to the local reader). */
export async function parseTasksAI(householdId: string, text: string, lang: 'en' | 'nb', partner: string | null): Promise<{ tasks: import('./quickAdd').ParsedTask[] | null; error: 'unavailable' | 'limit' | 'failed' | null }> {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const { data, error } = await supabase.functions.invoke('parse-tasks', { body: { household_id: householdId, text, lang, today: iso, partner } });
  if (error) {
    let code = '';
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    return { tasks: null, error: code === 'limit' ? 'limit' : code === 'not_configured' || /not found|404|Failed to send/i.test(String(error.message)) ? 'unavailable' : 'failed' };
  }
  return { tasks: (data as { tasks?: import('./quickAdd').ParsedTask[] } | null)?.tasks ?? [], error: null };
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
