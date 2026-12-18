// Catch up: overdue work one task at a time, most urgent first, each settled with one key: done, today, the next
// working day, a week later, waiting for the client, or skipped. What is left can be spread over the next working
// days in one go. Every step can be undone from its message.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarClock, CalendarDays, Check, CheckCircle2, Clock, ExternalLink, Shuffle, Sun } from 'lucide-react';
import { useStore } from '../data/store';
import { overdueQueue, spreadOver, workingDays } from '../lib/catchUp';
import { addDays, type ISODate } from '../lib/dates';
import { formatDayShort } from '../lib/format';
import { toBusinessDay } from '../lib/holidays';
import { taskPeriod } from '../lib/recurrence';
import { isOpen, type Occurrence } from '../lib/types';
import { DueDate, PriorityLabel } from '../ui/badges';
import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { Dialog } from '../ui/overlay';
import { useToast } from '../ui/toast';
import { ChecklistBadge } from './Checklist';
import { waitedDays } from './TaskPanel';
import { useUI } from './ui-state';

/** How many working days "spread the rest" uses. */
const SPREAD_DAYS = 5;

type Outcome = 'done' | 'moved' | 'waiting' | 'skipped';

export function CatchUp() {
  const ui = useUI();
  return ui.catchUp ? <CatchUpDialog onClose={() => ui.setCatchUp(false)} /> : null;
}

function CatchUpDialog({ onClose }: { onClose: () => void }) {
  const ui = useUI();
  const toast = useToast();
  const { snap, today, clientById, calendar, patchOccurrence, run } = useStore();
  // The queue is fixed when the dialog opens, so settling one task never reshuffles the rest.
  const [queue] = useState(() => overdueQueue(snap.occurrences, today).map((t) => t.id));
  const [at, setAt] = useState(0);
  const [outcomes, setOutcomes] = useState<Map<string, Outcome>>(new Map());
  // What each choice changed, newest last, so Back can put it back and show that task again.
  const [history, setHistory] = useState<{ index: number; id: string; undo: Partial<Occurrence> | null }[]>([]);
  const byId = useMemo(() => new Map(snap.occurrences.map((o) => [o.id, o])), [snap.occurrences]);
  // A task finished or removed elsewhere meanwhile is passed over.
  const live = (id: string) => { const t = byId.get(id); return t && isOpen(t.status) ? t : undefined; };
  const task = at < queue.length ? live(queue[at]) : undefined;
  useEffect(() => { if (at < queue.length && !live(queue[at])) setAt((i) => i + 1); }); // eslint-disable-line react-hooks/exhaustive-deps

  const nextDay = toBusinessDay(addDays(today, 1), 1, calendar);
  const inAWeek = toBusinessDay(addDays(today, 7), 1, calendar);
  const rest = queue.slice(at).map(live).filter((t): t is Occurrence => !!t);

  const settle = (t: Occurrence, o: Outcome, patch: Partial<Occurrence> | null, message: string) => {
    const undo = patch && Object.fromEntries(Object.keys(patch).map((k) => [k, t[k as keyof Occurrence]])) as Partial<Occurrence>;
    setOutcomes((m) => new Map(m).set(t.id, o));
    setHistory((h) => [...h, { index: at, id: t.id, undo }]);
    setAt(at + 1);
    if (patch) void patchOccurrence(t.id, patch, message);
  };
  const act = {
    done: (t: Occurrence) => settle(t, 'done', { status: 'done' }, `Done: ${t.title}`),
    move: (t: Occurrence, d: ISODate) => settle(t, 'moved', { dueDate: d }, `Moved to ${d === today ? 'today' : formatDayShort(d)}`),
    waiting: (t: Occurrence) => settle(t, 'waiting', { status: 'waiting' }, 'Waiting for client'),
    skip: (t: Occurrence) => settle(t, 'skipped', null, ''),
  };
  // Back undoes the last choice and shows that task again. Tasks passed over because they were finished elsewhere
  // are not stepped back into.
  const back = () => {
    const last = history[history.length - 1];
    if (!last || at >= queue.length) return;
    if (last.undo) void patchOccurrence(last.id, last.undo);
    setHistory((h) => h.slice(0, -1));
    setOutcomes((m) => { const n = new Map(m); n.delete(last.id); return n; });
    setAt(last.index);
  };

  const [spreading, setSpreading] = useState(false);
  const spread = async () => {
    const days = workingDays(today, SPREAD_DAYS, calendar);
    const moving = new Set(rest.map((t) => t.id));
    const load = (d: ISODate) => snap.occurrences.filter((o) => o.dueDate === d && isOpen(o.status) && !moving.has(o.id)).length;
    const plan = spreadOver(rest, days, load);
    const before = rest.map((t) => ({ id: t.id, dueDate: t.dueDate }));
    setSpreading(true);
    const n = await run(async (repo) => { for (const [id, d] of plan) await repo.updateOccurrence(id, { dueDate: d }); return plan.size; });
    setSpreading(false);
    if (!n) return;
    setOutcomes((m) => { const x = new Map(m); for (const id of plan.keys()) x.set(id, 'moved'); return x; });
    setAt(queue.length);
    toast.show(`${n} task${n === 1 ? '' : 's'} spread over ${formatDayShort(days[0])}–${formatDayShort(days[days.length - 1])}`, {
      undo: () => void run(async (repo) => { for (const b of before) await repo.updateOccurrence(b.id, { dueDate: b.dueDate }); return true; }),
    });
  };

  // One key per choice, as on the buttons.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select,[role=menu]')) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'backspace') { e.preventDefault(); back(); return; }
    if (!task) return;
    const run = { d: () => act.done(task), t: () => act.move(task, today), n: () => act.move(task, nextDay), l: () => act.move(task, inAWeek), w: () => act.waiting(task), s: () => act.skip(task), arrowright: () => act.skip(task), o: () => { onClose(); ui.openTask(task.id); } }[k];
    if (run) { e.preventDefault(); run(); }
  };
  useEffect(() => { const on = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);

  const finished = at >= queue.length;
  const count = (o: Outcome) => [...outcomes.values()].filter((x) => x === o).length;
  const client = task ? clientById.get(task.clientId) : undefined;
  const period = task ? taskPeriod(task) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} width="max-w-xl" title="Catch up"
      description={queue.length ? 'Overdue work, one task at a time: the most urgent and the oldest first.' : undefined}
      footer={finished || !queue.length ? <Button variant="primary" onClick={onClose}>Close</Button> : <>
        <Button variant="ghost" className="mr-auto" loading={spreading} onClick={() => void spread()}
          title={`Each remaining task goes to the least busy of the next ${SPREAD_DAYS} working days, the most urgent first`}>
          <Shuffle /> Spread {rest.length === 1 ? 'the last one' : `the ${rest.length} left`} over {SPREAD_DAYS} working days
        </Button>
        <Button onClick={onClose}>Stop here</Button>
      </>}>
      {!queue.length ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <CheckCircle2 className="size-8 text-ok" />
          <p className="text-[14px] font-semibold">Nothing overdue</p>
          <p className="text-[13px] text-ink-3">Everything due so far is done or has a new date.</p>
        </div>
      ) : finished ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center" role="status">
          <CheckCircle2 className="size-8 text-ok" />
          <p className="text-[14px] font-semibold">{count('skipped') ? 'Gone through' : 'All caught up'}</p>
          <p className="num text-[13px] text-ink-2">
            {[[count('done'), 'done'], [count('moved'), 'moved'], [count('waiting'), 'waiting for the client'], [count('skipped'), 'left as they were']]
              .filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ') || 'Nothing changed'}
          </p>
        </div>
      ) : task ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="num shrink-0 text-[12px] text-ink-3" aria-live="polite">{at + 1} of {queue.length}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="Gone through" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={at}>
              <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(at / queue.length) * 100}%` }} />
            </div>
            <button onClick={back} disabled={!history.length} aria-label="Back to the previous task" title="Back: undo the last choice (←)"
              className="flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink disabled:opacity-40"><ArrowLeft className="size-4" /></button>
          </div>

          <div key={task.id} className="animate-rise-in rounded-xl border border-line bg-canvas/40 p-4">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{task.title}</p>
              <ChecklistBadge items={task.checklist} />
            </div>
            <p className="mt-0.5 truncate text-[12.5px] text-ink-2">{[client?.name, period].filter(Boolean).join(' · ')}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px]">
              <DueDate date={task.dueDate} today={today} open />
              {task.priority !== 'normal' && <PriorityLabel priority={task.priority} />}
              {task.status === 'waiting' && task.waitingSince && <span className="inline-flex items-center gap-1 text-warn"><Clock className="size-3.5" /> Waiting {waitedDays(task.waitingSince, today)}</span>}
              {task.status === 'in_progress' && <span className="text-accent-ink">In progress</span>}
            </div>
            {task.description && <p className="mt-3 line-clamp-3 text-[12.5px] whitespace-pre-line text-ink-3">{task.description}</p>}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Choice k="D" onClick={() => act.done(task)} primary><Check /> Done</Choice>
            <Choice k="T" onClick={() => act.move(task, today)}><Sun /> Today</Choice>
            <Choice k="N" onClick={() => act.move(task, nextDay)}><CalendarClock /> Next working day <Muted>{formatDayShort(nextDay)}</Muted></Choice>
            <Choice k="L" onClick={() => act.move(task, inAWeek)}><CalendarDays /> A week later <Muted>{formatDayShort(inAWeek)}</Muted></Choice>
            {task.status !== 'waiting' && <Choice k="W" onClick={() => act.waiting(task)}><Clock /> Waiting for client</Choice>}
            <Choice k="S" onClick={() => act.skip(task)}><ArrowRight /> Skip</Choice>
          </div>
          <button onClick={() => { onClose(); ui.openTask(task.id); }} className="inline-flex items-center gap-1.5 self-start text-[12.5px] text-ink-3 hover:text-ink">
            <ExternalLink className="size-3.5" /> Open the task for more (O)
          </button>
        </div>
      ) : null}
    </Dialog>
  );
}

function Choice({ k, onClick, primary, children }: { k: string; onClick: () => void; primary?: boolean; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-keyshortcuts={k.toLowerCase()}
      className={cn('flex h-10 min-w-0 items-center gap-2 rounded-lg border px-3 text-left text-[13px] font-medium transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
        primary ? 'border-accent bg-accent text-on-accent hover:bg-accent-hover' : 'border-line bg-surface hover:border-line-strong hover:bg-hover')}>
      <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{children}</span>
      <kbd className={cn('num rounded border px-1 text-[10.5px]', primary ? 'border-white/30 text-on-accent/90' : 'border-line text-ink-3')}>{k}</kbd>
    </button>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <span className="num truncate font-normal text-ink-3">{children}</span>;
