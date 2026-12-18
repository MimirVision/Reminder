import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { glide } from '@/lib/glide';
import { ActionSheetIOS, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  acceptSuggestion, completeMemory, deleteMemory, dismissSuggestion, listMembers, listMemories, listPhotoUrls, listPlaces, purgeDismissed, reopenMemory,
  getPrepSettings, listAppliances, listPrepStock, listTasks, requestSuggestion, schemaProblem, setOrder, softDelete, statusFor, subscribeHousehold, updateMemory,
} from '@/lib/api';
import { AddBar } from '@/lib/AddBar';
import { CalendarView } from '@/lib/CalendarView';
import { Chip } from '@/lib/Chip';
import { FilterSheet } from '@/lib/FilterSheet';
import { Glass } from '@/lib/glass';
import { MapSheet, tabBarSpace, type Snap } from '@/lib/MapSheet';
import { useI18n } from '@/lib/i18n';
import { failedItems, flush, pending, queuedToMemory, retryFailed } from '@/lib/outbox';
import { RecapCard } from '@/lib/RecapCard';
import { TrashSheet } from '@/lib/TrashSheet';
import { WeatherCard } from '@/lib/WeatherCard';
import { warrantiesEnding } from '../../shared/lib/register';
import { expiringSoon } from '../../shared/lib/prep';
import { useWeatherCard } from '@/lib/useWeather';
import { ensureNotifyPermission, mapPins, refreshRegions, scheduleBriefings, scheduleWeather, scheduleDueReminders, scheduleExpiries, scheduleLeaveReminders, scheduleWarranties, setBadge, type Pin } from '@/lib/reminders';
import { readJson, writeJson } from '@/lib/store';
import { useSession } from '@/lib/session';
import { font, useTheme } from '@/lib/theme';
import { useToast } from '@/lib/Toast';
import { TodoMap } from '@/lib/TodoMap';
import { TodoRow } from '@/lib/TodoRow';
import { Tour, tourSeen } from '@/lib/Tour';
import { StatStrip } from '@/lib/StatStrip';
import { BAR_SPACE, Btn, Card, Field, Icon, Muted, PlaceChip, SectionLabel, Title, styles } from '@/lib/ui';
import { distanceM } from '../../core/geo.ts';
import { placeLabel, recurringLabel } from '../../shared/lib/labels';
import { nextOccurrence } from '../../shared/lib/recurrence';
import { addDays, dueBucket, dueLabel, formatDay, todayISO } from '../../shared/lib/when';
import { matchTodos } from '../../shared/lib/search';
import { groupTasks } from '../../core/maintenance.ts';
import { moveStep } from '../../shared/lib/order';
import { allTags } from '../../shared/lib/tags';
import { activeCount, applyFilter, noFilter, type Filter } from '../../shared/lib/todoFilter';
import { compareTodos, groupUpcoming, isLate, rescheduleTargets } from '../../shared/lib/todoGroups';
import type { Member, Memory, Place } from '@/lib/types';
import type { LatLon } from '../../core/types.ts';

const NEAR_M = 3000;
const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

type Group = { placeId: string; label: string; distance: number | null; items: Memory[] };

export default function Todo() {
  const th = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, tn, locale } = useI18n();
  const toast = useToast();
  const { household, session } = useSession();
  const [mode, setMode] = useState<'list' | 'calendar' | 'map'>('list');
  const [filter, setFilter] = useState<Filter>(noFilter);
  const [filtering, setFiltering] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState(false);
  const [trash, setTrash] = useState(false);
  const [houseDue, setHouseDue] = useState(0);
  const [warranties, setWarranties] = useState<{ name: string; days: number }[]>([]);
  const [prepExpiring, setPrepExpiring] = useState(0);
  const reloadRef = useRef<() => void>(() => {});
  const weather = useWeatherCard(household?.id, () => reloadRef.current());
  const [schemaBad, setSchemaBad] = useState(false);
  const [offline, setOffline] = useState(false);
  const [recapOn, setRecapOn] = useState(() => readJson<boolean>('hm.recap', false));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [doneList, setDoneList] = useState<Memory[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [photos, setPhotos] = useState<Record<string, string[]>>({});
  const [pins, setPins] = useState<Pin[]>([]);
  const [here, setHere] = useState<LatLon | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [queued, setQueued] = useState(pending().length);
  const [loaded, setLoaded] = useState(false);
  const [tour, setTour] = useState(false);
  const [doneTicks, setDoneTicks] = useState(0);
  const [sheetSnap, setSheetSnap] = useState<Snap>('half');
  const [sheetH, setSheetH] = useState(300);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const uid = session?.user.id ?? '';

  const load = useCallback(async () => {
    if (!household) return;
    let latest: { m: Memory[]; p: Place[] } | null = null;
    const waiting = pending().filter((p) => p.household_id === household.id).map((p) => queuedToMemory(p, uid));
    try {
      await flush();
      const [m, p, mem] = await Promise.all([listMemories(household.id, ['inbox', 'active']), listPlaces(household.id), listMembers(household.id)]);
      setOffline(false);
      writeJson('hm.lastSync', Date.now());
      writeJson('hm.cache.memories', m.slice(0, 100)); // so the list still opens with no connection
      setMemories([...pending().filter((q) => q.household_id === household.id && !m.some((x) => x.id === q.id)).map((q) => queuedToMemory(q, uid)), ...m]);
      setPlaces(p);
      setMembers(mem);
      listPhotoUrls(m.map((x) => x.id)).then(setPhotos).catch(() => {}); // photos never hold up the list or the reminders
      void scheduleDueReminders([...waiting, ...m]); // to-dos still waiting to be sent ring too
      void scheduleBriefings([...waiting, ...m]);
      void scheduleWeather(household.id).then(() => weather.refresh());
      void scheduleWarranties(household.id);
      void scheduleExpiries(household.id);
      latest = { m, p };
      void setBadge(m, todayISO());
      await refreshRegions().catch(() => {});
    } catch {
      setOffline(true);
      // Offline: keep what we have (or the last list we saw), plus what was written on this phone.
      setMemories((cur) => [...waiting, ...(cur.filter((x) => !x.pending).length > 0 ? cur.filter((x) => !x.pending) : readJson<Memory[]>('hm.cache.memories', []).filter((x) => !waiting.some((w) => w.id === x.id)))]);
    }
    setLoaded(true);
    const mp = await mapPins().catch(() => ({ here: null, pins: [] as Pin[] }));
    setPins(mp.pins);
    setHere(mp.here);
    if (latest) void scheduleLeaveReminders(latest.m, latest.p, mp.here, mp.pins);
    setQueued(pending().length);
  }, [household, uid]);
  reloadRef.current = () => { void load(); };

  useEffect(() => { void load(); }, [load]);
  const checkSchema = useCallback(() => { schemaProblem().then((p) => { setSchemaBad(!!p); writeJson('hm.schemaBad', !!p); }).catch(() => {}); }, []);
  useEffect(() => { checkSchema(); }, [checkSchema]);
  // House jobs that are due show as a small card on top, so they are not forgotten when you never open House.
  useFocusEffect(useCallback(() => { if (household) listTasks(household.id).then((tasks) => setHouseDue(groupTasks(tasks, todayISO()).due.length)).catch(() => {});
    if (household) Promise.all([getPrepSettings(household.id), listPrepStock(household.id)]).then(([p, s]) => setPrepExpiring(expiringSoon(s, todayISO(), p.lead_days).length)).catch(() => {});
    if (household) listAppliances(household.id).then((list) => setWarranties(warrantiesEnding(list, todayISO(), 30).slice(0, 3))).catch(() => {}); }, [household]));
  const loadDone = useCallback(async () => { if (household) setDoneList(await listMemories(household.id, ['done']).catch(() => [])); }, [household]);
  useEffect(() => { if (showDone) void loadDone(); }, [showDone, loadDone]);
  useFocusEffect(useCallback(() => { setRecapOn(readJson<boolean>('hm.recap', false)); void load(); }, [load])); // after the add screen closes or a setting changes
  useEffect(() => { if (household) void purgeDismissed(household.id).catch(() => {}); }, [household]);

  // Live: a to-do your partner adds shows up without pulling to refresh.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!household) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = subscribeHousehold(household.id, () => { clearTimeout(timer); timer = setTimeout(() => void loadRef.current(), 250); });
    return () => { clearTimeout(timer); off(); };
  }, [household]);

  // Ask for notifications once, on the first visit. iOS only lists an app under Settings, Notifications after it has asked.
  useEffect(() => {
    if (!loaded || readJson<boolean>('hm.askedNotify', false)) return;
    const id = setTimeout(() => { writeJson('hm.askedNotify', true); void ensureNotifyPermission(); }, 1200);
    return () => clearTimeout(id);
  }, [loaded]);

  // First visit with nothing set up: a short guided start.
  useEffect(() => {
    if (loaded && household && memories.length === 0 && places.length === 0 && !tourSeen(household.id)) setTour(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Ask for place suggestions for a few to-dos that have none yet (once per to-do; silent if not set up).
  const suggestOff = useRef(false);
  useEffect(() => {
    if (suggestOff.current) return;
    const todo = memories.filter((m) => !m.pending && !m.place_id && m.body && !m.suggested_at).slice(0, 3);
    if (todo.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const m of todo) {
        const r = await requestSuggestion(m.id);
        if (r.unavailable) suggestOff.current = true;
        if (cancelled || r.unavailable) return;
        setMemories((cur) => cur.map((x) => (x.id === m.id ? { ...x, suggestion: r.suggestion, suggested_at: new Date().toISOString() } : x)));
      }
    })();
    return () => { cancelled = true; };
  }, [memories]);

  const labelOf = useCallback((p: Place) => placeLabel(p, t), [t]);
  const placeName = (id: string | null) => { const p = places.find((x) => x.id === id); return p ? labelOf(p) : undefined; };

  // "For me" / "For Kari" keep what is for that person and what is for anyone.
  const partner = members.find((m) => m.user_id !== uid) ?? null;
  const tagList = useMemo(() => allTags(memories), [memories]);
  const visible = useMemo(() => applyFilter(memories, filter, uid, partner?.user_id ?? null), [memories, filter, partner, uid]);

  const { today, upcoming, near, atPlace, anytime } = useMemo(() => {
    const today = visible.filter((m) => dueBucket(m) === 'today').sort(compareTodos);
    const upcoming = groupUpcoming(visible, todayISO());
    const undated = visible.filter((m) => dueBucket(m) === 'none').sort(compareTodos);
    const byPlace = new Map<string, Memory[]>();
    const anytime: Memory[] = [];
    for (const m of undated) {
      if (!m.place_id) anytime.push(m);
      else byPlace.set(m.place_id, [...(byPlace.get(m.place_id) ?? []), m]);
    }
    const near: Group[] = [];
    const atPlace: Group[] = [];
    for (const [placeId, items] of byPlace) {
      const place = places.find((p) => p.id === placeId);
      const pinsHere = pins.filter((p) => p.placeId === placeId);
      const closest = here && pinsHere.length
        ? pinsHere.map((p) => ({ p, d: distanceM(here, { lat: p.lat, lon: p.lon }) })).sort((a, b) => a.d - b.d)[0]
        : null;
      const g: Group = { placeId, label: closest?.p.label ?? (place ? labelOf(place) : t('todo.somewhere')), distance: closest?.d ?? null, items };
      (closest && closest.d <= NEAR_M ? near : atPlace).push(g);
    }
    near.sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    return { today, upcoming, near, atPlace, anytime };
  }, [visible, places, pins, here, labelOf, t]);

  const nameOf = (id: string) => members.find((m) => m.user_id === id)?.display_name ?? null;
  const ago = (iso: string) => {
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
    if (mins < 1) return t('time.now');
    if (mins < 60) return t('time.min', { n: mins });
    const hours = Math.round(mins / 60);
    return hours < 24 ? t('time.hour', { n: hours }) : new Date(iso).toLocaleDateString(locale);
  };
  const byline = (m: Memory) => (m.author_id === uid ? undefined : `${nameOf(m.author_id) ?? t('common.partner')} · ${ago(m.created_at)}`);

  const report = (e: unknown) => toast({ text: t('sync.actionFailed', { msg: e instanceof Error ? e.message : String(e) }) });

  async function complete(m: Memory) {
    if (m.pending) { toast({ text: t('sync.stillSending') }); void flush().then(() => load()); return; }
    glide();
    setMemories((cur) => cur.filter((x) => x.id !== m.id));
    setDoneTicks((n) => n + 1);
    try {
      const next = await completeMemory(m.id);
      const text = next && m.due_on && m.repeat_rule ? t('toast.doneRepeat', { date: formatDay(nextOccurrence(m.due_on, m.repeat_rule, todayISO()), locale) }) : t('toast.done');
      toast({ text, undo: () => void (async () => { await reopenMemory(m.id, m).catch(() => {}); if (next) await deleteMemory(next).catch(() => {}); await load(); })() });
    } catch (e) {
      toast({ text: t('sync.completeFailed', { msg: e instanceof Error ? e.message : String(e) }) });
    } finally {
      void load();
    }
  }

  async function remove(m: Memory) {
    glide();
    setMemories((cur) => cur.filter((x) => x.id !== m.id));
    try {
      await softDelete(m.id);
      toast({ text: t('toast.deleted'), undo: () => void (async () => { await updateMemory(m.id, { status: statusFor(m) }).catch(() => {}); await load(); })() });
    } catch (e) { report(e); } finally {
      void load();
    }
  }

  const openList = (placeId: string, label: string) => router.push({ pathname: '/list/[placeId]', params: { placeId, label } });

  // Reorder mode: arrows on each row move it inside its own group (today, a day, a place, anytime).
  async function move(group: Memory[], m: Memory, dir: -1 | 1) {
    const ups = moveStep(group, m.id, dir);
    if (!ups) return;
    setMemories((cur) => cur.map((x) => { const u = ups.find((y) => y.id === x.id); return u ? { ...x, sort_order: u.sort_order } : x; }));
    try { await setOrder(ups); } catch (e) { report(e); } finally { void load(); }
  }
  const reorderFor = (group: Memory[], m: Memory) => reordering && !m.pending
    ? { up: group[0]?.id === m.id ? undefined : () => void move(group, m, -1), down: group[group.length - 1]?.id === m.id ? undefined : () => void move(group, m, 1) } : undefined;

  const row = (m: Memory, o: { place?: boolean; meta?: boolean; group?: Memory[] } = {}) => {
    const due = dueLabel(m, t, locale);
    return (
      <TodoRow key={m.id} m={m} photos={photos[m.id]} due={due || undefined} dueLate={!!m.due_on && m.due_on < todayISO()}
        place={o.place || m.place_trigger === 'leave' ? (m.place_trigger === 'leave' ? t('row.leaving', { place: placeName(m.place_id) ?? t('todo.somewhere') }) : placeName(m.place_id)) : undefined} forName={members.length > 1 && m.assignee_id ? (m.assignee_id === uid ? t('row.forYou') : t('row.for', { name: nameOf(m.assignee_id) ?? t('common.partner') })) : undefined} byline={o.meta === false ? undefined : byline(m)}
        author={members.length > 1 ? { id: m.author_id, name: nameOf(m.author_id) } : null}
        onToggle={() => void complete(m)} onEdit={() => router.push({ pathname: '/add', params: { id: m.id } })} onDelete={() => void remove(m)}
        onReschedule={m.pending ? undefined : () => reschedule(m)} onChecklist={(items) => void tickStep(m, items)} reorder={o.group ? reorderFor(o.group, m) : undefined}
        select={picking && !m.pending ? { on: picked.has(m.id), toggle: () => setPicked((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; }) } : undefined}>
        {m.suggestion && (
          <View style={{ gap: 8, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: th.line, padding: 12, backgroundColor: th.tint }}>
            <PlaceChip label={m.suggestion.kind === 'recurring' ? t('suggest.recurring', { label: m.suggestion.recurring ? recurringLabel(m.suggestion.recurring, t) : m.suggestion.label }) : m.suggestion.label} icon={m.suggestion.kind === 'recurring' ? 'arrow.triangle.2.circlepath' : 'mappin'} />
            {m.suggestion.reason ? <Muted>{m.suggestion.reason}</Muted> : null}
            <View style={styles.row}>
              <Btn small primary label={m.suggestion.kind === 'recurring' ? t('suggest.makeRecurring') : t('suggest.add')} onPress={async () => { if (household) { await acceptSuggestion(m.id, household.id, m.suggestion!).catch(() => {}); void load(); } }} />
              <Btn small label={t('suggest.no')} onPress={async () => { await dismissSuggestion(m.id).catch(() => {}); void load(); }} />
            </View>
          </View>
        )}
      </TodoRow>
    );
  };

  // "Tomorrow", then the weekday and date.
  const dayHeading = (iso: string) => (iso === addDays(todayISO(), 1) ? t('when.tomorrow') : formatDay(iso, locale));

  // Move to another day without opening the editor.
  function reschedule(m: Memory) {
    const targets = rescheduleTargets(todayISO(), new Date().getDay());
    const labels = [...targets.map((o) => `${t(`resched.${o.id}` as 'resched.today')} · ${formatDay(o.date, locale)}`), t('resched.pick'), ...(m.due_on ? [t('resched.none')] : []), t('common.cancel')];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: (m.body || t('todo.photo')).split('\n')[0], options: labels, cancelButtonIndex: labels.length - 1, userInterfaceStyle: th.dark ? 'dark' : 'light' },
      (i) => {
        if (i < targets.length) void moveTo(m, targets[i].date);
        else if (i === targets.length) router.push({ pathname: '/add', params: { id: m.id } });
        else if (m.due_on && i === targets.length + 1) void moveTo(m, null);
      },
    );
  }

  async function moveTo(m: Memory, date: string | null) {
    const was = { due_on: m.due_on, due_time: m.due_time, repeat_rule: m.repeat_rule ?? null, remind_before: m.remind_before ?? null };
    const patch = (d: typeof was) => ({
      due_on: d.due_on, due_time: d.due_on ? d.due_time : null, repeat_rule: d.due_on ? d.repeat_rule : null,
      ...(d.remind_before != null || m.remind_before != null ? { remind_before: d.due_on ? d.remind_before : null } : {}),
      status: statusFor({ place_id: m.place_id, due_on: d.due_on }),
    });
    glide();
    setMemories((cur) => cur.map((x) => (x.id === m.id ? { ...x, due_on: date, due_time: date ? x.due_time : null } : x)));
    try {
      await updateMemory(m.id, patch({ ...was, due_on: date }));
      toast({ text: t('toast.saved'), undo: () => void (async () => { await updateMemory(m.id, patch(was)).catch(() => {}); await load(); })() });
    } catch (e) { report(e); } finally { void load(); }
  }

  async function tickStep(m: Memory, items: NonNullable<Memory['checklist']>) {
    setMemories((cur) => cur.map((x) => (x.id === m.id ? { ...x, checklist: items } : x)));
    try { await updateMemory(m.id, { checklist: items }); } catch (e) { report(e); } finally { void load(); }
  }

  const lateOnes = visible.filter((m) => !m.pending && isLate(m, todayISO()));
  async function moveLateToToday() {
    const day = todayISO();
    glide();
    setMemories((cur) => cur.map((x) => (lateOnes.some((l) => l.id === x.id) ? { ...x, due_on: day } : x)));
    try { for (const m of lateOnes) await updateMemory(m.id, { due_on: day }); toast({ text: t('late.moved') }); } catch (e) { report(e); } finally { void load(); }
  }

  const section = (title: string, items: Memory[]) => items.length === 0 ? null : (
    <View style={{ gap: 6 }} key={title}>
      <SectionLabel count={items.length}>{title}</SectionLabel>
      <View style={{ backgroundColor: th.card, borderRadius: 20, paddingHorizontal: 16, overflow: 'hidden' }}>{items.map((m) => row(m, { place: true, group: items }))}</View>
    </View>
  );

  const groupCard = (g: Group) => {
    const shown = g.items;
    return (
      <Card key={g.placeId} gap={2}>
        <Pressable accessibilityRole="button" onPress={() => openList(g.placeId, g.label)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 4 }}>
          <PlaceChip label={g.label} />
          {g.distance != null && <Text style={{ color: th.muted, fontSize: 13, fontFamily: font.semi }}>{km(g.distance)}</Text>}
        </Pressable>
        {shown.map((m) => row(m, { meta: g.items.length === 1, group: g.items }))}
        {!reordering && <Pressable accessibilityRole="button" onPress={() => openList(g.placeId, g.label)} style={{ paddingTop: 6 }}>
          <Text style={{ color: th.accentText, fontSize: 14, fontFamily: font.semi }}>
            {t('todo.openList')}
          </Text>
        </Pressable>}
      </Card>
    );
  };

  // Every place on the map as a card: the ones with to-dos first, then the nearest.
  const entries = useMemo(() => pins.map((p) => ({
    pin: p, distance: here ? distanceM(here, { lat: p.lat, lon: p.lon }) : null,
  })).sort((a, b) => (b.pin.count > 0 ? 1 : 0) - (a.pin.count > 0 ? 1 : 0) || (a.distance ?? 1e12) - (b.distance ?? 1e12) || a.pin.label.localeCompare(b.pin.label, locale)), [pins, here, locale]);
  const withTodos = entries.filter((e) => e.pin.count > 0);
  const without = entries.filter((e) => e.pin.count === 0);

  const selectPin = (p: Pin) => { setSelectedKey(p.key); setSheetSnap((s) => (s === 'peek' ? 'half' : s)); };

  async function locate() {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.granted) await load();
    } catch { /* the prompt can fail on a simulator */ }
  }

  const card = ({ pin, distance }: { pin: Pin; distance: number | null }) => (
    <Pressable key={pin.key} accessibilityRole="button" onPress={() => selectPin(pin)}
      style={{ borderRadius: 18, borderWidth: selectedKey === pin.key ? 2 : 1, borderColor: selectedKey === pin.key ? th.accent : th.line, backgroundColor: th.card, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: th.ink, fontSize: 17, fontFamily: font.semi }}>{pin.label}</Text>
          {distance != null && <Muted>{t('map.away', { d: km(distance) })}</Muted>}
        </View>
        <View style={{ borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, backgroundColor: pin.count ? th.tint : 'transparent', borderWidth: pin.count ? 0 : 1, borderColor: th.line }}>
          <Text style={{ color: pin.count ? th.tintInk : th.muted, fontSize: 13, fontFamily: font.semi }}>{pin.count ? tn('map.todos', pin.count) : t('map.noTodos')}</Text>
        </View>
      </View>
      <View style={styles.row}>
        <Btn small label={t('todo.openList')} onPress={() => openList(pin.placeId, pin.label)} />
        <Btn small label={t('where.directions')} onPress={() => void Linking.openURL(`https://maps.apple.com/?dirflg=d&daddr=${pin.lat.toFixed(6)},${pin.lon.toFixed(6)}`)} />
      </View>
    </Pressable>
  );

  const segmented = (wide: boolean) => (
    <Glass interactive style={{ borderRadius: 24, padding: 3, flexDirection: 'row', alignSelf: wide ? 'stretch' : 'auto' }}>
      {([['list', 'list.bullet'], ['calendar', 'calendar'], ['map', 'map']] as const).map(([m, ic]) => (
        <Pressable key={m} accessibilityRole="button" accessibilityLabel={t(`view.${m}` as 'view.list')} accessibilityState={{ selected: mode === m }} onPress={() => { setMode(m); setReordering(false); }}
          style={{ flex: wide ? 1 : undefined, width: wide ? undefined : 46, height: 38, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: mode === m ? (th.dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.85)') : 'transparent' }}>
          <Icon name={ic} size={16} color={th.ink} />
          {wide && <Text numberOfLines={1} style={{ color: th.ink, fontSize: 14, fontFamily: font.semi }}>{t(`view.${m}` as 'view.list')}</Text>}
        </Pressable>
      ))}
    </Glass>
  );

  const openMenu = () => {
    const labels = [t('more.done'), t('bulk.select'), t('more.reorder'), t('more.route'), t('more.trash'), t('common.cancel')];
    ActionSheetIOS.showActionSheetWithOptions({ options: labels, cancelButtonIndex: 5, userInterfaceStyle: th.dark ? 'dark' : 'light' }, (i) => {
      if (i === 0) { setMode('list'); setSearching(false); setQuery(''); setShowDone(true); }
      else if (i === 1) { setMode('list'); setShowDone(false); setReordering(false); setSearching(false); setPicking(true); }
      else if (i === 2) { setMode('list'); setShowDone(false); setReordering(true); }
      else if (i === 3) router.push('/route');
      else if (i === 4) setTrash(true);
    });
  };
  const found = searching && query.trim() && !showDone ? matchTodos(memories, query, placeName, (m) => dueLabel(m, t, locale)) : null;
  // Select several to-dos and finish, move or delete them together.
  const endPicking = () => { setPicking(false); setPicked(new Set()); };
  const chosen = () => memories.filter((m) => picked.has(m.id) && !m.pending);
  async function bulkDone() {
    const list = chosen();
    endPicking();
    glide();
    setMemories((cur) => cur.filter((x) => !list.some((l) => l.id === x.id)));
    setDoneTicks((n) => n + list.length);
    const nexts: string[] = [];
    try {
      for (const m of list) { const n = await completeMemory(m.id); if (n) nexts.push(n); }
      toast({ text: tn('bulk.completed', list.length), undo: () => void (async () => { for (const m of list) await reopenMemory(m.id, m).catch(() => {}); for (const n of nexts) await deleteMemory(n).catch(() => {}); await load(); })() });
    } catch (e) { report(e); } finally { void load(); }
  }
  async function bulkDelete() {
    const list = chosen();
    endPicking();
    glide();
    setMemories((cur) => cur.filter((x) => !list.some((l) => l.id === x.id)));
    try {
      for (const m of list) await softDelete(m.id);
      toast({ text: tn('bulk.deleted', list.length), undo: () => void (async () => { for (const m of list) await updateMemory(m.id, { status: statusFor(m) }).catch(() => {}); await load(); })() });
    } catch (e) { report(e); } finally { void load(); }
  }
  function bulkMove() {
    const list = chosen();
    const targets = rescheduleTargets(todayISO(), new Date().getDay());
    const labels = [...targets.map((o) => `${t(`resched.${o.id}` as 'resched.today')} · ${formatDay(o.date, locale)}`), t('resched.none'), t('common.cancel')];
    ActionSheetIOS.showActionSheetWithOptions({ title: tn('bulk.count', list.length), options: labels, cancelButtonIndex: labels.length - 1, userInterfaceStyle: th.dark ? 'dark' : 'light' }, (i) => {
      if (i >= labels.length - 1) return;
      const date = i < targets.length ? targets[i].date : null;
      endPicking();
      glide();
      setMemories((cur) => cur.map((x) => (list.some((l) => l.id === x.id) ? { ...x, due_on: date, due_time: date ? x.due_time : null } : x)));
      void (async () => {
        try {
          for (const m of list) await updateMemory(m.id, { due_on: date, due_time: date ? m.due_time : null, repeat_rule: date ? m.repeat_rule ?? null : null, status: statusFor({ place_id: m.place_id, due_on: date }) });
          toast({ text: tn('bulk.moved', list.length), undo: () => void (async () => { for (const m of list) await updateMemory(m.id, { due_on: m.due_on, due_time: m.due_time, repeat_rule: m.repeat_rule ?? null, status: statusFor(m) }).catch(() => {}); await load(); })() });
        } catch (e) { report(e); } finally { void load(); }
      })();
    });
  }
  async function reopenDone(m: Memory) {
    setDoneList((cur) => cur.filter((x) => x.id !== m.id));
    try { await reopenMemory(m.id, m); } catch (e) { report(e); } finally { void load(); void loadDone(); }
  }

  const partnerName = partner ? partner.display_name || t('common.partner') : null;
  const pill = (label: string, onPress: () => void) => <Chip key={label} on label={`${label}  ✕`} onPress={onPress} />;

  if (mode === 'map') {
    return (
      <View style={{ flex: 1, backgroundColor: th.bg }}>
        <TodoMap pins={pins} here={here} selectedKey={selectedKey} bottomInset={sheetH} onOpen={selectPin} />
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          {segmented(false)}
          <Pressable accessibilityRole="button" accessibilityLabel={t('route.open')} onPress={() => router.push('/route')} style={{ position: 'absolute', right: 0 }}>
            <Glass interactive style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}><Icon name="location.north" size={18} /></Glass>
          </Pressable>
        </View>
        {sheetSnap !== 'full' && (
          <Pressable accessibilityRole="button" accessibilityLabel={t('todo.addAria')} onPress={() => router.push('/add')}
            style={{ position: 'absolute', right: 16, bottom: sheetH + tabBarSpace(insets.bottom) + 14, width: 54, height: 54, borderRadius: 27, backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
            <Icon name="plus" size={24} color="#FFFFFF" />
          </Pressable>
        )}
        <MapSheet snap={sheetSnap} onSnap={setSheetSnap} onHeight={setSheetH} title={here ? t('map.nearYou') : t('map.places')}>
          {!here && (
            <View style={{ gap: 8, alignItems: 'flex-start' }}>
              <Muted>{t('map.locationOff')}</Muted>
              <Btn small label={t('map.allowLocation')} onPress={() => void locate()} />
            </View>
          )}
          {places.length === 0 && <Muted>{t('map.empty')}</Muted>}
          {withTodos.map(card)}
          {without.length > 0 && <SectionLabel>{t('map.otherPlaces')}</SectionLabel>}
          {without.map(card)}
        </MapSheet>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <ScrollView
        contentContainerStyle={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: BAR_SPACE + 20 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}><Title>{showDone ? t('todo.doneTitle') : t('todo.title')}</Title></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {!showDone && (
              <Pressable accessibilityRole="button" accessibilityLabel={t('search.open')} accessibilityState={{ selected: searching }} onPress={() => { setSearching((v) => !v); setQuery(''); }}>
                <Glass interactive style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' }}><Icon name="magnifyingglass" size={17} color={th.ink} /></Glass>
              </Pressable>
            )}
            {!showDone && (
              <Pressable accessibilityRole="button" accessibilityLabel={activeCount(filter) ? `${t('filter.button')} (${activeCount(filter)})` : t('filter.button')} onPress={() => setFiltering(true)}>
                <Glass interactive style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="line.3.horizontal.decrease" size={17} color={activeCount(filter) ? th.accentText : th.ink} />
                  {activeCount(filter) > 0 && (
                    <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: '#FFFFFF', fontSize: 11, fontFamily: font.semi }}>{activeCount(filter)}</Text>
                    </View>
                  )}
                </Glass>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel={t('more.label')} onPress={openMenu}>
              <Glass interactive style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' }}><Icon name="ellipsis" size={18} color={th.ink} /></Glass>
            </Pressable>
            {showDone ? <Btn small label={t('todo.back')} onPress={() => setShowDone(false)} /> : null}
          </View>
        </View>
        {!showDone && segmented(true)}
        {searching && !showDone && <Field autoFocus placeholder={t('search.placeholder')} value={query} onChangeText={setQuery} returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false} />}
        {schemaBad && (
          <View style={{ gap: 8, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.tint }}>
            <Text accessibilityRole="alert" style={{ color: th.tintInk, fontSize: 15, fontFamily: font.semi }}>{t('schema.outdated')}</Text>
            <Muted>{t('schema.how')}</Muted>
            <View style={styles.row}><Btn small label={t('schema.recheck')} onPress={checkSchema} /></View>
          </View>
        )}
        {offline && <Muted>{t('offline.banner')}</Muted>}
        {queued > 0 && <Muted>{tn('sync.waiting', queued)}</Muted>}
        {failedItems().length > 0 && (
          <View style={{ gap: 8, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.tint }}>
            <Text style={{ color: th.tintInk, fontSize: 14, fontFamily: font.semi }}>{tn('sync.failed', failedItems().length)}</Text>
            <Muted>{failedItems()[0].msg}</Muted>
            <View style={styles.row}><Btn small label={t('sync.retry')} onPress={() => { retryFailed(); void load(); }} /></View>
          </View>
        )}
        {showDone || searching ? null : reordering ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.card }}>
            <Text style={{ flex: 1, color: th.muted, fontSize: 14, fontFamily: font.body }}>{t('reorder.hint')}</Text>
            <Btn small primary label={t('reorder.done')} onPress={() => setReordering(false)} />
          </View>
        ) : activeCount(filter) > 0 ? (
          <View style={styles.row}>
            {filter.who !== 'all' && partnerName != null && pill(filter.who === 'mine' ? t('filter.mine') : t('filter.theirs', { name: partnerName }), () => setFilter({ ...filter, who: 'all' }))}
            {filter.minPriority > 0 && pill(`${t(`prio.${filter.minPriority}` as 'prio.1')}+`, () => setFilter({ ...filter, minPriority: 0 }))}
            {filter.tag && pill(`#${filter.tag}`, () => setFilter({ ...filter, tag: null }))}
          </View>
        ) : null}
        {recapOn && household && <RecapCard household={household} members={members} refreshKey={doneTicks} />}
        {loaded && memories.length === 0 && (
          <View style={{ alignItems: 'center', gap: 6, paddingVertical: 36 }}>
            <Text style={{ color: th.ink, fontFamily: font.display, fontSize: 22 }}>{t('todo.empty.title')}</Text>
            <Muted>{t('todo.empty.body')}</Muted>
          </View>
        )}
        {showDone ? (
          doneList.length === 0 ? <Muted>{t('todo.done.empty')}</Muted> : (
            <View style={{ backgroundColor: th.card, borderRadius: 20, paddingHorizontal: 16, overflow: 'hidden' }}>
              {doneList.map((m) => (
                <TodoRow key={m.id} m={m} done due={dueLabel(m, t, locale) || undefined} place={placeName(m.place_id)} doneBy={m.done_by && members.length > 1 ? nameOf(m.done_by) : undefined}
                  author={null} onToggle={() => void reopenDone(m)} onEdit={() => router.push({ pathname: '/add', params: { id: m.id } })} />
              ))}
            </View>
          )
        ) : found ? (
          found.length === 0 ? <Muted>{t('search.none', { q: query.trim() })}</Muted> : (
            <View style={{ gap: 6 }}>
              <SectionLabel>{tn('search.results', found.length)}</SectionLabel>
              <View style={{ backgroundColor: th.card, borderRadius: 20, paddingHorizontal: 16, overflow: 'hidden' }}>{found.map((m) => row(m, { place: true }))}</View>
            </View>
          )
        ) : mode === 'calendar' ? (
          <CalendarView memories={visible} row={(m) => row(m, { place: true })} onAdd={(d) => router.push({ pathname: '/add', params: { date: d } })} />
        ) : (<>
        <WeatherCard alerts={weather.active} done={weather.done} onTick={(a, item) => void weather.tick(a, item)} />
        {prepExpiring > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.card }}>
            <Text style={{ flex: 1, color: th.ink, fontSize: 14, fontFamily: font.semi }}>{tn('prep.todoCard', prepExpiring)}</Text>
            <Btn small label={t('housecard.open')} onPress={() => { writeJson('hm.houseMode', 'prep'); router.navigate('/house'); }} />
          </View>
        )}
        {memories.length > 0 && <StatStrip memories={memories} />}
        {warranties.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.card }}>
            <Text style={{ flex: 1, color: th.ink, fontSize: 14, fontFamily: font.semi }}>{t('warr.card', { names: warranties.map((w) => t('warr.cardDays', { name: w.name, n: w.days })).join(', ') })}</Text>
            <Btn small label={t('housecard.open')} onPress={() => { writeJson('hm.houseMode', 'register'); router.navigate('/house'); }} />
          </View>
        )}
        {houseDue > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.card }}>
            <Text style={{ flex: 1, color: th.ink, fontSize: 14, fontFamily: font.semi }}>{tn('housecard.due', houseDue)}</Text>
            <Btn small label={t('housecard.open')} onPress={() => router.navigate('/house')} />
          </View>
        )}
        {lateOnes.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 16, padding: 12, paddingLeft: 16, backgroundColor: th.tint }}>
            <Text style={{ flex: 1, color: th.tintInk, fontSize: 14, fontFamily: font.semi }}>{tn('late.banner', lateOnes.length)}</Text>
            <Btn small label={t('late.moveToday')} onPress={() => void moveLateToToday()} />
          </View>
        )}
        {section(t('todo.sec.today'), today)}
        {loaded && memories.length > 0 && today.length === 0 && <Muted>{t('todo.nothingToday')}</Muted>}
        {upcoming.map((g) => section(dayHeading(g.date), g.items))}
        {near.length > 0 && <SectionLabel>{t('map.nearYou')}</SectionLabel>}
        {near.map(groupCard)}
        {atPlace.length > 0 && <SectionLabel count={atPlace.reduce((n, g) => n + g.items.length, 0)}>{t('todo.sec.place')}</SectionLabel>}
        {atPlace.map(groupCard)}
        {section(t('todo.sec.anytime'), anytime)}
        {memories.length > 0 && visible.length === 0 && activeCount(filter) > 0 && <Muted>{t('filter.none')}</Muted>}
        </>)}
      </ScrollView>
      {picking ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 12) + 74 }}>
          <Glass style={{ borderRadius: 26, padding: 12, gap: 10 }}>
            <Text style={{ color: th.ink, fontFamily: font.semi, fontSize: 15 }}>{picked.size > 0 ? tn('bulk.count', picked.size) : t('bulk.hint')}</Text>
            <View style={styles.row}>
              <Btn small primary disabled={picked.size === 0} label={t('bulk.done')} onPress={() => void bulkDone()} />
              <Btn small disabled={picked.size === 0} label={t('bulk.move')} onPress={bulkMove} />
              <Btn small danger disabled={picked.size === 0} label={t('bulk.delete')} onPress={() => void bulkDelete()} />
              <Btn small label={t('bulk.cancel')} onPress={endPicking} />
            </View>
          </Glass>
        </View>
      ) : <AddBar />}
      {household && <TrashSheet visible={trash} householdId={household.id} onClose={() => setTrash(false)} onRestored={() => void load()} />}
      <FilterSheet visible={filtering} value={filter} onChange={setFilter} partnerName={partnerName} tags={tagList} onClose={() => setFiltering(false)} />
      {tour && household && <Tour householdId={household.id} onClose={() => setTour(false)} onChanged={() => void load()} />}
    </View>
  );
}
