// Catch up: overdue work one task at a time, most urgent first, each settled with one key: done, today, the next
// working day, a week later, waiting for the client, or skipped. What is left can be spread over the next working
// days in one go. Every step can be undone from its message.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarClock, CalendarDays, Check, CircleCheckBig, Clock, Shuffle, Sun, Undo2, type LucideIcon } from 'lucide-react';
import { useStore } from '../data/store';
import { overdueQueue, spreadOver, workingDays } from '../lib/catchUp';
import { addDays, type ISODate } from '../lib/dates';
import { formatDayShort } from '../lib/format';
import { toBusinessDay } from '../lib/holidays';
import { taskPeriod } from '../lib/recurrence';
import { isOpen, type Occurrence } from '../lib/types';
import { ClientAvatar } from '../ui/avatar';
import { DueDate, PriorityLabel, StatusText } from '../ui/badges';
import { Button, IconButton, Kbd } from '../ui/button';
import { cn } from '../ui/cn';
import { Bar } from '../ui/meter';
import { Dialog } from '../ui/overlay';
import { EmptyState } from '../ui/states';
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
    <Dialog open onOpenChange={(o) => !o && onClose()} width="max-w-[600px]" title="Catch up"
      description={queue.length ? 'Overdue work, one task at a time: the most urgent and the oldest first.' : undefined}
      footer={finished || !queue.length ? <Button variant="primary" onClick={onClose}>Close</Button> : <>
        <Button variant="ghost" className="mr-auto -ml-3" loading={spreading} onClick={() => void spread()}
          title={`Each remaining task goes to the least busy of the next ${SPREAD_DAYS} working days, the most urgent first`}>
          <Shuffle /> Spread {rest.length === 1 ? 'the last one' : `the ${rest.length} left`} over {SPREAD_DAYS} working days
        </Button>
        <Button className="max-sm:hidden" onClick={onClose}>Stop here</Button>
      </>}>
      {!queue.length ? (
        <EmptyState compact icon={CircleCheckBig} tone="ok" title="Nothing overdue" body="Everything due so far is done or has a new date." />
      ) : finished ? (
        <div role="status">
          <EmptyState compact icon={CircleCheckBig} tone="ok" title={count('skipped') ? 'Gone through' : 'All caught up'}
            body={<span className="num">{[[count('done'), 'done'], [count('moved'), 'moved'], [count('waiting'), 'waiting for the client'], [count('skipped'), 'left as they were']]
              .filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ') || 'Nothing changed'}</span>} />
        </div>
      ) : task ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="num shrink-0 text-small text-ink-2" aria-live="polite">{at + 1} of {queue.length}</span>
            <Bar value={at} total={queue.length} label={`${at} of ${queue.length} gone through`} className="flex-1" />
            <IconButton label="Back to the previous task" title="Back: undo the last choice" keys="←" size="sm" onClick={back} disabled={!history.length}><Undo2 /></IconButton>
          </div>

          <div key={task.id} className="animate-rise-in rounded-xl border border-line bg-surface p-4 shadow-soft">
            <div className="flex items-start gap-3">
              {client && <ClientAvatar id={client.id} name={client.name} size="md" />}
              <div className="min-w-0 flex-1">
                <p className="text-title leading-snug font-semibold">{task.title}</p>
                <p className="mt-0.5 truncate text-small text-ink-2">{[client?.name, period].filter(Boolean).join(' · ')}</p>
              </div>
              <ChecklistBadge items={task.checklist} className="mt-1" />
            </div>
            <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line pt-3 text-small">
              <DueDate date={task.dueDate} today={today} open />
              {task.priority !== 'normal' && <PriorityLabel priority={task.priority} />}
              {task.status === 'waiting' && task.waitingSince
                ? <span className="inline-flex items-center gap-1.5 text-ink-2"><Clock className="size-3.5 text-warn" strokeWidth={2.2} /> Waiting {waitedDays(task.waitingSince, today)}</span>
                : task.status !== 'todo' && <StatusText status={task.status} />}
            </div>
            {task.description && <p className="mt-2.5 line-clamp-3 text-small whitespace-pre-line text-ink-3">{task.description}</p>}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Choice k="D" icon={Check} label="Done" onClick={() => act.done(task)} primary />
            <Choice k="T" icon={Sun} label="Today" onClick={() => act.move(task, today)} />
            <Choice k="N" icon={CalendarClock} label="Next working day" date={formatDayShort(nextDay)} onClick={() => act.move(task, nextDay)} />
            <Choice k="L" icon={CalendarDays} label="A week later" date={formatDayShort(inAWeek)} onClick={() => act.move(task, inAWeek)} />
            {task.status !== 'waiting' && <Choice k="W" icon={Clock} label="Waiting for client" short="Waiting" onClick={() => act.waiting(task)} />}
            <Choice k="S" icon={ArrowRight} label="Skip" onClick={() => act.skip(task)} />
          </div>
          <button onClick={() => { onClose(); ui.openTask(task.id); }} aria-keyshortcuts="o" className="group inline-flex items-center gap-2 self-start text-small text-ink-3 hover:text-ink">
            <span className="group-hover:underline">Open the task for more</span> <Kbd>O</Kbd>
          </button>
        </div>
      ) : null}
    </Dialog>
  );
}

/** One way to settle the task. On a phone the ones that move it are named by the date alone, so all fit in view. */
function Choice({ k, icon: Icon, label, short, date, onClick, primary }: { k: string; icon: LucideIcon; label: string; short?: string; date?: string; onClick: () => void; primary?: boolean }) {
  const phone = short ?? date;
  return (
    <button onClick={onClick} aria-label={date ? `${label}, ${date}` : label} aria-keyshortcuts={k.toLowerCase()}
      className={cn('flex h-10 min-w-0 items-center gap-2.5 rounded-lg border px-3 text-left text-body font-medium transition-[background-color,border-color,scale] duration-100 active:scale-[0.99]',
        primary ? 'border-transparent bg-accent text-on-accent shadow-fill hover:bg-accent-hover' : 'border-line-strong bg-surface shadow-soft hover:border-control hover:bg-hover')}>
      <Icon className="size-4 shrink-0" />
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className={cn('truncate', phone && 'max-sm:hidden')}>{label}</span>
        {short && <span className="truncate sm:hidden">{short}</span>}
        {date && <span className="num truncate sm:text-small sm:font-normal sm:text-ink-3">{date}</span>}
      </span>
      <Kbd className={primary ? '!border-white/25 !bg-white/15 !text-on-accent' : undefined}>{k}</Kbd>
    </button>
  );
}
