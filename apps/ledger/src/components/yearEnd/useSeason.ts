// One season of årsoppgjør, worked out from the store: every client in it, where each step stands, the risk, what
// needs you next, and how to change a client's year-end. The page, the client tab and the Home widget all read it.
import { useCallback, useMemo } from 'react';
import { checkTb, type TbCheck } from '../../lib/trialBalance';
import { useStore } from '../../data/store';
import { profileFromRegistry, readRegistry } from '../../lib/brreg';
import type { Client, Occurrence } from '../../lib/types';
import {
  checklistFor, checklistProgress, deadlineSummary, focusItems, guessProfile, milestoneViews, newYearEnd, nextStep, progressOf,
  readSeasonSettings, readYearEnd, readyQueue, riskOf, seasonFor, seasonTasks, strayTasks, type MilestoneView, type Risk, type SeasonSettings,
  type StrayTask, type YearEndData, type YearEndProfile,
} from '../../lib/yearEnd';
import { docsDue, docsSummary, seasonDocItems, type DocItem, type DocsDue, type DocsSummary } from '../../lib/yearEndDocs';
import { byName } from '../../lib/names';

export interface SeasonRow {
  client: Client;
  data: YearEndData;
  views: MilestoneView[];
  risk: Risk;
  progress: { done: number; total: number; ratio: number };
  next: MilestoneView | null;
  /** The season's documentation list, and where it stands. */
  docItems: DocItem[];
  docs: DocsSummary;
  /** When the client's documents are due, while something is awaited. */
  docsDue: DocsDue | null;
  /** The saldobalanse checked against the list, once one has been pasted. */
  tb: TbCheck | null;
  checklist: { done: number; total: number };
  /** Last season, for "last year" dates and notes. */
  prev: { data: YearEndData; views: MilestoneView[] } | null;
  /** Open tasks for steps that no longer apply. */
  stray: StrayTask[];
}

export function useSeason(year: number) {
  const { snap, today, saveYearEnds, yearEndData } = useStore();
  const settings: SeasonSettings = useMemo(() => readSeasonSettings(snap.workspace.settings.yearEnd), [snap.workspace.settings.yearEnd]);

  const tasksByClient = useMemo(() => {
    const m = new Map<string, Occurrence[]>();
    for (const o of snap.occurrences) m.set(o.clientId, [...(m.get(o.clientId) ?? []), o]);
    return m;
  }, [snap.occurrences]);

  /** A first profile: Enhetsregisteret's facts when they have been fetched, a guess from names, tasks and notes for the rest. */
  const guess = useCallback((c: Client): YearEndProfile => {
    const g = guessProfile(c, tasksByClient.get(c.id) ?? [], snap.schedules);
    const info = readRegistry(c.registry);
    return info ? profileFromRegistry(g, info) : g;
  }, [tasksByClient, snap.schedules]);

  const stored = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    for (const y of snap.yearEnds) m.set(`${y.clientId}|${y.year}`, y.data);
    return m;
  }, [snap.yearEnds]);

  const read = useCallback((c: Client, y: number): YearEndData | null => {
    const raw = stored.get(`${c.id}|${y}`);
    return raw ? readYearEnd(raw, guess(c)) : null;
  }, [stored, guess]);

  const viewsOf = useCallback((c: Client, y: number, data: YearEndData, tasks = seasonTasks(c.id, y, tasksByClient.get(c.id) ?? [])) => milestoneViews({
    year: y, today, data, tasks, docs: seasonDocItems(data, c.documents), targets: settings.targets, filedYear: readRegistry(c.registry)?.lastAccounts ?? null,
  }), [today, tasksByClient, settings.targets]);

  const started = useMemo(() => snap.yearEnds.some((y) => y.year === year), [snap.yearEnds, year]);

  const { rows, excluded } = useMemo(() => {
    const rows: SeasonRow[] = [];
    const excluded: { client: Client; data: YearEndData }[] = [];
    for (const c of [...snap.clients].sort(byName)) {
      const data = read(c, year);
      if (!data) continue;
      if (!data.inScope) { excluded.push({ client: c, data }); continue; }
      const tasks = seasonTasks(c.id, year, tasksByClient.get(c.id) ?? []);
      const views = viewsOf(c, year, data, tasks);
      const docItems = seasonDocItems(data, c.documents);
      const prevData = read(c, year - 1);
      rows.push({
        client: c, data, views, risk: riskOf(views, data, docItems, today), progress: progressOf(views), next: nextStep(views),
        docItems, docs: docsSummary(docItems, today), docsDue: docsDue(docItems, data.docsDueBy, today, year, settings.docsDays),
        tb: data.tb ? checkTb(data.tb, docItems) : null,
        checklist: checklistProgress(checklistFor(data)),
        prev: prevData ? { data: prevData, views: viewsOf(c, year - 1, prevData) } : null,
        stray: strayTasks(data, tasks),
      });
    }
    return { rows, excluded };
  }, [snap.clients, read, viewsOf, year, today, tasksByClient, settings.docsDays]);

  const seasonClients = useMemo(() => rows.map((r) => ({ clientId: r.client.id, data: r.data, views: r.views, docs: r.docItems })), [rows]);
  const focus = useMemo(() => focusItems(seasonClients, year, today, settings.docsDays), [seasonClients, year, today, settings.docsDays]);
  const summary = useMemo(() => deadlineSummary(seasonClients), [seasonClients]);
  /** The clients whose closing work can start, most urgent first, then those with only a little missing. */
  const queue = useMemo(() => readyQueue(seasonClients), [seasonClients]);

  /** A client's season as it stands now (changes still being saved included), or a new one. */
  const current = useCallback((c: Client): YearEndData => {
    const raw = yearEndData(c.id, year);
    if (raw) return readYearEnd(raw, guess(c));
    return newYearEnd(guess(c), read(c, year - 1), readRegistry(c.registry)?.chair, year);
  }, [yearEndData, year, guess, read]);

  const update = useCallback((c: Client, fn: (d: YearEndData) => YearEndData) => saveYearEnds([{ clientId: c.id, year, data: fn(current(c)) }]), [saveYearEnds, year, current]);
  const updateMany = useCallback((cs: Client[], fn: (d: YearEndData, c: Client) => YearEndData) =>
    saveYearEnds(cs.map((c) => ({ clientId: c.id, year, data: fn(current(c), c) }))), [saveYearEnds, year, current]);

  return { year, today, settings, started, rows, excluded, focus, summary, queue, guess, read, current, update, updateMany };
}

export type Season = ReturnType<typeof useSeason>;

/** The seasons there is something to show for: the current one, and any with saved year-ends. */
export function useSeasonYears(): number[] {
  const { snap, today } = useStore();
  return useMemo(() => [...new Set([seasonFor(today), ...snap.yearEnds.map((y) => y.year)])].sort((a, b) => b - a), [snap.yearEnds, today]);
}
