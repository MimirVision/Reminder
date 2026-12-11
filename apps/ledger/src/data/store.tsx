// The app's single source of truth while it runs: the workspace snapshot from the repository, plus every action.
// Screens read derived data from here and never keep their own copies, so the list, calendar, client pages and
// dashboard always show the same records.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { setWorkspaceTimeZone, todayIn, type ISODate } from '../lib/dates';
import { setLocale } from '../lib/format';
import { calendarOf, type HolidayCalendar } from '../lib/holidays';
import type { Client, Occurrence, Schedule, Snapshot, WorkspaceSettings, YearEnd } from '../lib/types';
import { isOpen } from '../lib/types';
import { isNotInstalled } from './config';
import { friendlyError, type Repo, type YearEndWrite } from './repo';
import { useToast } from '../ui/toast';

export type LoadState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'not_installed' } | { kind: 'error'; message: string };

interface Store {
  repo: Repo;
  state: LoadState;
  snap: Snapshot;
  today: ISODate;
  clientById: Map<string, Client>;
  scheduleById: Map<string, Schedule>;
  /** The holiday calendar due dates use: the workspace's choice, or none while the database is on an older ledger.sql. */
  calendar: HolidayCalendar;
  lastGeneration: { at: string; created: number; error: string | null } | null;
  reload(): Promise<void>;
  /** Runs a change, shows its outcome, and refreshes. Returns false if it failed (the error is shown). */
  run<T>(fn: (repo: Repo) => Promise<T>, opts?: { success?: string | ((r: T) => string); generate?: boolean; quiet?: boolean }): Promise<T | undefined>;
  /** Updates a task immediately on screen and saves it; reverts with a message if saving fails. */
  patchOccurrence(id: string, patch: Partial<Occurrence>, success?: string): Promise<boolean>;
  /** Changes workspace settings on screen at once and saves them in order; a failure shows a message and reloads. */
  saveSettings(patch: Partial<WorkspaceSettings>): Promise<boolean>;
  /** Year-ends: on screen at once, saved in order; a failure shows a message and reloads. */
  saveYearEnds(rows: YearEndWrite[]): Promise<boolean>;
  /** A client's year-end data as it stands now, including changes still being saved. Null when there is none. */
  yearEndData(clientId: string, year: number): Record<string, unknown> | null;
}

const yearEndKey = (clientId: string, year: number) => `${clientId}|${year}`;
/** Lays year-ends that are still being saved over a list. */
function withPending(list: YearEnd[], pending: Map<string, YearEnd>): YearEnd[] {
  if (!pending.size) return list;
  const rest = new Map(pending);
  const out = list.map((y) => {
    const p = rest.get(yearEndKey(y.clientId, y.year));
    if (!p) return y;
    rest.delete(yearEndKey(y.clientId, y.year));
    return { ...p, id: y.id };
  });
  return [...out, ...rest.values()];
}

const EMPTY: Snapshot = {
  workspace: { id: '', name: '', timezone: 'Europe/Oslo', settings: {} },
  clients: [], schedules: [], pauses: [], occurrences: [], reviews: [], meetings: [], yearEnds: [], activity: [], runs: [],
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  const toast = useToast();
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [today, setToday] = useState(() => todayIn());
  const [genError, setGenError] = useState<string | null>(null);
  const refreshTimer = useRef<number | undefined>(undefined);
  const settingsRef = useRef<WorkspaceSettings>({});
  const settingsQueue = useRef<Promise<unknown>>(Promise.resolve());
  // Changes still on their way to the database. A reload that started before they landed would bring back the old
  // values, so they are laid over whatever a reload returns until they are saved.
  const pendingSettings = useRef(0);
  const pendingPatches = useRef(new Map<string, Partial<Occurrence>[]>());
  const pendingYearEnds = useRef(new Map<string, YearEnd>());
  const yearEndSeq = useRef(new Map<string, number>());
  const yearEndQueue = useRef<Promise<unknown>>(Promise.resolve());
  const snapRef = useRef(snap);
  snapRef.current = snap;

  // Reloads can overlap (a refresh after a change, another change meanwhile). Only the latest one started is shown,
  // so an older answer arriving late can't bring back data from before a change.
  const loadSeq = useRef(0);
  const reload = useCallback(async () => {
    const seq = ++loadSeq.current;
    const loaded = await repo.load();
    if (seq !== loadSeq.current) return;
    const s = { ...loaded };
    if (pendingSettings.current > 0) s.workspace = { ...loaded.workspace, settings: settingsRef.current };
    else settingsRef.current = loaded.workspace.settings;
    if (pendingPatches.current.size) {
      s.occurrences = loaded.occurrences.map((o) => {
        const ps = pendingPatches.current.get(o.id);
        return ps ? Object.assign({ ...o }, ...ps) : o;
      });
    }
    s.yearEnds = withPending(loaded.yearEnds ?? [], pendingYearEnds.current);
    setSnap(s);
    if (s.workspace.settings.locale) setLocale(s.workspace.settings.locale);
    setWorkspaceTimeZone(s.workspace.timezone);
    setToday(todayIn(s.workspace.timezone));
  }, [repo]);

  // On open: create anything that is due, then load. Generation is idempotent, so this is safe on every open/refresh.
  const open = useCallback(async () => {
    setState((s) => (s.kind === 'ready' ? s : { kind: 'loading' }));
    try {
      try {
        await repo.generate();
        setGenError(null);
      } catch (e) {
        if (isNotInstalled(e)) throw e;
        setGenError(friendlyError(e));
      }
      await reload();
      setState({ kind: 'ready' });
    } catch (e) {
      setState(isNotInstalled(e) ? { kind: 'not_installed' } : { kind: 'error', message: friendlyError(e) });
    }
  }, [repo, reload]);

  useEffect(() => { void open(); }, [open]);

  // When the date changes while Ledger is open (it often stays open overnight), generate and refresh.
  useEffect(() => {
    const t = window.setInterval(() => {
      const d = todayIn(snap.workspace.timezone || undefined);
      if (d !== today) void open();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [today, snap.workspace.timezone, open]);

  // Refresh quietly when the window comes back after a while, so a second device's changes show up.
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 5 * 60_000) void open();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [open]);

  const softRefresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => { reload().catch(() => {}); }, 1200);
  }, [reload]);

  const run: Store['run'] = useCallback(async (fn, opts = {}) => {
    try {
      const r = await fn(repo);
      if (opts.generate) await repo.generate().catch((e) => setGenError(friendlyError(e)));
      await reload();
      if (opts.success) toast.show(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      return r;
    } catch (e) {
      if (!opts.quiet) toast.show(friendlyError(e), { tone: 'error' });
      await reload().catch(() => {});
      return undefined;
    }
  }, [repo, reload, toast]);

  const patchOccurrence: Store['patchOccurrence'] = useCallback(async (id, patch, success) => {
    const before = snapRef.current.occurrences.find((o) => o.id === id);
    const apply = (o: Occurrence): Occurrence => {
      const next = { ...o, ...patch };
      if (patch.status) {
        next.completedAt = patch.status === 'done' ? (patch.completedAt ?? o.completedAt ?? new Date().toISOString()) : null;
        next.waitingSince = patch.status === 'waiting' ? (o.status === 'waiting' ? o.waitingSince : new Date().toISOString()) : null;
      }
      return next;
    };
    setSnap((s) => ({ ...s, occurrences: s.occurrences.map((o) => (o.id === id ? apply(o) : o)) }));
    const pending = pendingPatches.current;
    pending.set(id, [...(pending.get(id) ?? []), patch]);
    const settle = () => {
      const rest = (pending.get(id) ?? []).filter((p) => p !== patch);
      if (rest.length) pending.set(id, rest); else pending.delete(id);
    };
    try {
      await repo.updateOccurrence(id, patch);
      settle();
      // Undo puts back exactly what this change replaced, including when it was completed.
      const undoPatch = before ? { ...pick(before, patch), ...(patch.status && before.status === 'done' ? { completedAt: before.completedAt } : {}) } : null;
      if (success) toast.show(success, undoPatch ? { undo: () => { void patchOccurrenceRef.current(id, undoPatch); } } : {});
      // Finishing a step makes the next ones ready: say which.
      if (before && isOpen(before.status) && patch.status && !isOpen(patch.status)) {
        const next = snapRef.current.occurrences.filter((o) => o.afterId === id && isOpen(o.status));
        if (next.length) toast.show(next.length === 1 ? `Next step is ready: ${next[0].title}` : `${next.length} next steps are ready: ${next.map((o) => o.title).join(', ')}`);
      }
      softRefresh();
      return true;
    } catch (e) {
      settle();
      toast.show(friendlyError(e), { tone: 'error' });
      // Reload rather than restore a copy: other changes to the same task may have saved meanwhile.
      await reload().catch(() => {});
      return false;
    }
  }, [repo, toast, softRefresh, reload]);
  const patchOccurrenceRef = useRef(patchOccurrence);
  patchOccurrenceRef.current = patchOccurrence;

  const clientById = useMemo(() => new Map(snap.clients.map((c) => [c.id, c])), [snap.clients]);
  const scheduleById = useMemo(() => new Map(snap.schedules.map((s) => [s.id, s])), [snap.schedules]);
  const calendar: HolidayCalendar = repo.current ? calendarOf(snap.workspace.settings) : 'none';
  const lastGeneration = useMemo(() => {
    const r = snap.runs[0];
    if (!r) return null;
    return { at: r.finishedAt ?? r.startedAt, created: r.created, error: genError ?? (r.errors.length ? `${r.errors.length} schedule${r.errors.length === 1 ? '' : 's'} failed: ${r.errors[0].message}` : null) };
  }, [snap.runs, genError]);

  const saveSettings: Store['saveSettings'] = useCallback((patch) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    pendingSettings.current++;
    setSnap((s) => ({ ...s, workspace: { ...s.workspace, settings: next } }));
    const job = settingsQueue.current.then(() => repo.updateWorkspace({ settings: next })).then(() => { pendingSettings.current--; return true; }, async (e) => {
      pendingSettings.current--;
      toast.show(friendlyError(e), { tone: 'error' });
      await reload().catch(() => {});
      return false;
    });
    settingsQueue.current = job;
    return job;
  }, [repo, toast, reload]);

  const saveYearEnds: Store['saveYearEnds'] = useCallback((rows) => {
    if (!rows.length) return Promise.resolve(true);
    const stamp = new Date().toISOString();
    const mine: [string, number][] = [];
    for (const r of rows) {
      const key = yearEndKey(r.clientId, r.year);
      const before = pendingYearEnds.current.get(key) ?? snapRef.current.yearEnds.find((y) => y.clientId === r.clientId && y.year === r.year);
      pendingYearEnds.current.set(key, {
        id: before?.id ?? `pending-${key}`, workspaceId: snapRef.current.workspace.id, clientId: r.clientId, year: r.year,
        data: r.data as Record<string, unknown>, updatedAt: stamp,
      });
      const n = (yearEndSeq.current.get(key) ?? 0) + 1;
      yearEndSeq.current.set(key, n);
      mine.push([key, n]);
    }
    const pending = pendingYearEnds.current;
    setSnap((s) => ({ ...s, yearEnds: withPending(s.yearEnds, pending) }));
    // Saved once the last change to a client's year has landed; until then a reload keeps showing it.
    const settle = () => { for (const [key, n] of mine) if (yearEndSeq.current.get(key) === n) pending.delete(key); };
    const job = yearEndQueue.current.then(() => repo.saveYearEnds(rows)).then(() => { settle(); return true; }, async (e) => {
      settle();
      toast.show(friendlyError(e), { tone: 'error' });
      await reload().catch(() => {});
      return false;
    });
    yearEndQueue.current = job;
    return job;
  }, [repo, toast, reload]);

  const yearEndData: Store['yearEndData'] = useCallback((clientId, year) => {
    const key = yearEndKey(clientId, year);
    return pendingYearEnds.current.get(key)?.data ?? snapRef.current.yearEnds.find((y) => y.clientId === clientId && y.year === year)?.data ?? null;
  }, []);

  const value: Store = { repo, state, snap, today, clientById, scheduleById, calendar, lastGeneration, reload: open, run, patchOccurrence, saveSettings, saveYearEnds, yearEndData };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function pick(o: Occurrence, patch: Partial<Occurrence>): Partial<Occurrence> {
  return Object.fromEntries(Object.keys(patch).map((k) => [k, o[k as keyof Occurrence]]));
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
