// Which overlay is open: the task panel, the new-task dialog, the schedule editor, the command palette, the import,
// catching up on overdue work.
// Kept above the screens so any screen can open them and the list underneath keeps its place.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ISODate } from '../lib/dates';
import { visited } from '../lib/recents';
import type { Schedule } from '../lib/types';

export interface NewTaskDefaults { clientId?: string; dueDate?: ISODate; title?: string; /** Open in several-clients mode. */ multi?: boolean }
/** The meeting dialog: a new one (with defaults) or an existing one. */
export type MeetingEditor = { mode: 'new'; date?: ISODate; start?: string; end?: string; clientId?: string } | { mode: 'edit'; id: string } | null;
export type ScheduleEditor = { mode: 'new'; clientId?: string; from?: Schedule } | { mode: 'edit'; id: string } | null;

interface UI {
  taskId: string | null;
  openTask(id: string | null): void;
  newTask: NewTaskDefaults | null;
  openNewTask(d?: NewTaskDefaults): void;
  closeNewTask(): void;
  schedule: ScheduleEditor;
  openSchedule(s: ScheduleEditor): void;
  palette: boolean;
  setPalette(o: boolean): void;
  newClient: boolean;
  setNewClient(o: boolean): void;
  meeting: MeetingEditor;
  openMeeting(m: MeetingEditor): void;
  /** The import dialog: closed (false), open to choose a file (true), or open with a file already chosen (dropped). */
  importing: boolean | File;
  openImport(file?: File): void;
  closeImport(): void;
  /** Going through overdue work one task at a time. */
  catchUp: boolean;
  setCatchUp(o: boolean): void;
  /** Whose page is open: a new task, meeting or schedule started there is for that client, unless it says otherwise. */
  pageClient: { current: string | undefined };
}

const Ctx = createContext<UI | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const pageClient = useRef<string | undefined>(undefined);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState<NewTaskDefaults | null>(null);
  const [schedule, setSchedule] = useState<ScheduleEditor>(null);
  const [palette, setPalette] = useState(false);
  const [newClient, setNewClient] = useState(false);
  const [meeting, setMeeting] = useState<MeetingEditor>(null);
  const [importing, setImporting] = useState<boolean | File>(false);
  const [catchUp, setCatchUp] = useState(false);
  const value = useMemo<UI>(() => ({
    taskId, openTask: (id) => { if (id) visited({ kind: 'task', id }); setTaskId(id); }, newTask, openNewTask: (d = {}) => setNewTask(d.multi ? d : { clientId: pageClient.current, ...d }), closeNewTask: () => setNewTask(null),
    schedule, openSchedule: (e) => { if (e?.mode === 'edit') visited({ kind: 'schedule', id: e.id }); setSchedule(e?.mode === 'new' ? { clientId: pageClient.current, ...e } : e); },
    palette, setPalette, newClient, setNewClient,
    meeting, openMeeting: (m) => setMeeting(m?.mode === 'new' ? { clientId: pageClient.current, ...m } : m),
    importing, openImport: (f?: File) => setImporting(f ?? true), closeImport: () => setImporting(false),
    catchUp, setCatchUp, pageClient,
  }), [taskId, newTask, schedule, palette, newClient, meeting, importing, catchUp]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUI(): UI {
  const u = useContext(Ctx);
  if (!u) throw new Error('useUI outside UIProvider');
  return u;
}

/** Marks a client's page as open for as long as it is shown. */
export function usePageClient(id: string) {
  const { pageClient } = useUI();
  useEffect(() => {
    pageClient.current = id;
    visited({ kind: 'client', id });
    return () => { pageClient.current = undefined; };
  }, [id, pageClient]);
}
