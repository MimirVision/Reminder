import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, CircleSlash, Copy, FileQuestion, Mail, MoreHorizontal, RotateCcw, Trash2, X } from 'lucide-react';
import { useStore } from '../data/store';
import { addDays, diffDays, localISODate, minutesNow, weekday, type ISODate } from '../lib/dates';
import { fromMinutes, isTime, toMinutes } from '../lib/meetings';
import { formatDate, formatDayLong, formatDayShort, formatTimestamp, relativeDue } from '../lib/format';
import { PRIORITY_LABEL, TYPE_LABEL } from '../lib/labels';
import { describeRecurrence, periodLabel, taskPeriod } from '../lib/recurrence';
import { PRIORITIES, TASK_TYPES, isOpen, type Occurrence } from '../lib/types';
import { ClientAvatar } from '../ui/avatar';
import { PriorityIcon, StatusPicker } from '../ui/badges';
import { cn } from '../ui/cn';
import { Button, IconButton } from '../ui/button';
import { DatePicker } from '../ui/datepicker';
import { FieldButton, Input, Select, Textarea } from '../ui/field';
import { Confirm, Menu, MenuItem, Sheet, SheetClose } from '../ui/overlay';
import { EmptyState } from '../ui/states';
import { ActivityList } from './ActivityList';
import { useTaskActions } from './TaskTable';
import { ChecklistEditor, progressOf } from './Checklist';
import { useUI } from './ui-state';
import { ReminderPicker } from './Notifications';
import { outstanding } from './ClientDocuments';
import { RequestDocumentsDialog } from './RequestDocuments';
import { chainOf, possibleSteps, waitingOn } from '../lib/chains';
import { notifySettings } from '../lib/reminders';
import { Link } from '../router';

export function TaskPanel() {
  const ui = useUI();
  const { snap } = useStore();
  // While it slides away it goes on showing what it showed, instead of an empty panel leaving.
  const last = useRef<Occurrence | undefined>(undefined);
  const id = ui.taskId ?? last.current?.id;
  const task = snap.occurrences.find((o) => o.id === id) ?? (ui.taskId ? undefined : last.current);
  last.current = task;
  // Back to the row of the task you ended up on, not the one you started from (when it is in one list only).
  const row = () => {
    const rows = document.querySelectorAll<HTMLElement>(`tr[data-task="${last.current?.id}"]`);
    return rows.length === 1 ? rows[0] : null;
  };
  return (
    <Sheet open={!!ui.taskId} onOpenChange={(o) => !o && ui.openTask(null)} title={task?.title ?? 'Task'} back={row}>
      {task ? <TaskDetail key={task.id} task={task} /> : ui.taskId ? <Gone /> : null}
    </Sheet>
  );
}

function Gone() {
  const ui = useUI();
  return (
    <div className="flex flex-1 items-center justify-center">
      <EmptyState icon={FileQuestion} title="This task no longer exists" body="It has been deleted, here or on another device." action={<Button onClick={() => ui.openTask(null)}>Close</Button>} />
    </div>
  );
}

/** "today", "1 day", "12 days": how long a task has been with the client. */
export function waitedDays(since: string, today: ISODate): string {
  const n = Math.max(0, diffDays(today, localISODate(new Date(since))));
  return n === 0 ? 'since today' : `${n} day${n === 1 ? '' : 's'}`;
}

/** Previous and next task in the list behind the panel (the rows on screen), with J and K. */
function Neighbours({ id }: { id: string }) {
  const ui = useUI();
  const step = (d: 1 | -1) => {
    const ids = [...document.querySelectorAll<HTMLElement>('tr[data-task]')].map((r) => r.dataset.task!);
    const i = ids.indexOf(id);
    const next = i < 0 ? undefined : ids[i + d];
    if (next) {
      ui.openTask(next);
      document.querySelector(`tr[data-task="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable],[role=menu]')) return;
      if (e.key === 'j' || e.key === 'k') { e.preventDefault(); step(e.key === 'j' ? 1 : -1); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  const ids = typeof document === 'undefined' ? [] : [...document.querySelectorAll<HTMLElement>('tr[data-task]')].map((r) => r.dataset.task!);
  const i = ids.indexOf(id);
  if (i < 0) return null;
  return (
    <div className="flex items-center max-sm:hidden">
      <IconButton label="Previous task" keys="K" disabled={i === 0} onClick={() => step(-1)}><ChevronUp /></IconButton>
      <IconButton label="Next task" keys="J" disabled={i === ids.length - 1} onClick={() => step(1)}><ChevronDown /></IconButton>
    </div>
  );
}

/** One property: its name, and its value on the same first line however many lines the value takes. */
function Row({ label, children, below }: { label: string; children: React.ReactNode; /** Under the value; on a phone it gets the full width. */ below?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] items-start gap-x-2">
      <div className="text-small leading-8 text-ink-3">{label}</div>
      <div className="flex min-h-8 min-w-0 flex-col items-start justify-center text-body text-ink">{children}</div>
      {below && <div className="col-span-2 mb-2.5 flex flex-col items-start gap-1.5 sm:col-span-1 sm:col-start-2">{below}</div>}
    </div>
  );
}

/** Quiet fields have room around their text; this puts the text itself on the same line as a plain value. */
const FLUSH = '-ml-2.5';
/** A time you type; the browser's own clock button would only repeat what the row already says. */
const CLOCK = '!px-1.5 [&::-webkit-calendar-picker-indicator]:hidden';
const section = 'text-small font-semibold text-ink';

function TaskDetail({ task }: { task: Occurrence }) {
  const ui = useUI();
  const { snap, today, clientById, scheduleById, patchOccurrence, run, repo } = useStore();
  const actions = useTaskActions();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.description);
  const [tags, setTags] = useState(task.tags.join(', '));
  const [confirm, setConfirm] = useState<'delete' | 'cancel' | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => setTitle(task.title), [task.title]);
  useEffect(() => setNotes(task.description), [task.description]);
  // By value: a reload brings a new array with the same tags, which must not wipe what is being typed.
  const savedTags = task.tags.join(', ');
  useEffect(() => setTags(savedTags), [savedTags]);

  const schedule = task.scheduleId ? scheduleById.get(task.scheduleId) : undefined;
  const client = clientById.get(task.clientId);
  const moved = task.scheduledDueDate && task.scheduledDueDate !== task.dueDate;
  const activeClients = snap.clients.filter((c) => c.status === 'active' || c.id === task.clientId);
  const history = snap.activity.filter((a) => a.entityId === task.id);

  const saveTitle = () => {
    const t = title.trim();
    if (!t) { setTitle(task.title); return; }
    if (t !== task.title) void patchOccurrence(task.id, { title: t }, 'Saved');
  };
  const saveTags = () => {
    const list = [...new Set(tags.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
    if (list.join(',') !== task.tags.join(',')) void patchOccurrence(task.id, { tags: list }, 'Saved');
  };
  const saveNotes = () => { if (notes !== task.description) void patchOccurrence(task.id, { description: notes }, 'Notes saved'); };
  // Closing the panel (Escape, the X, another task) never loses what was typed: anything unsaved is saved on the way out.
  const latest = useRef({ saveTitle, saveTags, saveNotes });
  latest.current = { saveTitle, saveTags, saveNotes };
  useEffect(() => () => { latest.current.saveTitle(); latest.current.saveNotes(); latest.current.saveTags(); }, []);

  return (
    <>
      <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-line px-4">
        <StatusPicker status={task.status} short={false} onChange={(s) => void patchOccurrence(task.id, { status: s }, 'Status updated')} />
        <div className="flex-1" />
        <Neighbours id={task.id} />
        {isOpen(task.status)
          ? <Button size="sm" variant="primary" onClick={() => void patchOccurrence(task.id, { status: 'done' }, 'Marked done')}><Check /> Mark done</Button>
          : <Button size="sm" onClick={() => void patchOccurrence(task.id, { status: 'todo' }, 'Reopened')}><RotateCcw /> Reopen</Button>}
        <Menu align="end" label="More actions" trigger={<IconButton label="More actions"><MoreHorizontal /></IconButton>}>
          <MenuItem onSelect={() => void actions.duplicate(task)}><Copy /> Duplicate</MenuItem>
          {task.scheduleId ? (
            <MenuItem onSelect={() => setConfirm('cancel')} disabled={task.status === 'cancelled'}><CircleSlash /> Cancel this occurrence</MenuItem>
          ) : (
            <MenuItem danger onSelect={() => setConfirm('delete')}><Trash2 /> Delete task</MenuItem>
          )}
        </Menu>
        <SheetClose asChild><IconButton label="Close panel"><X /></IconButton></SheetClose>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-8">
        <label htmlFor="task-title" className="sr-only">Title</label>
        <textarea
          id="task-title"
          value={title}
          rows={1}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ''))}
          onBlur={saveTitle}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
          maxLength={200}
          className="-mx-1.5 w-[calc(100%+12px)] resize-none rounded-md px-1.5 py-1 text-heading leading-snug font-semibold tracking-[-0.015em] [field-sizing:content] hover:bg-hover focus:bg-surface focus:ring-2 focus:ring-accent/20 focus:outline-none"
        />
        {client && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <Link to={`/clients/${client.id}`} onClick={() => ui.openTask(null)} className="group flex min-w-0 items-center gap-2 text-body text-ink-2 hover:text-accent">
              <ClientAvatar id={client.id} name={client.name} />
              <span className="truncate group-hover:underline">{client.name}</span>
              {client.reference && <span className="num shrink-0 text-small text-ink-3">{client.reference}</span>}
            </Link>
            {isOpen(task.status) && outstanding(client).length > 0 && (
              <button type="button" onClick={() => setAsking(true)} className="inline-flex items-center gap-1.5 text-small font-medium text-accent hover:underline">
                <Mail className="size-3.5" /> Request {outstanding(client).length} missing document{outstanding(client).length === 1 ? '' : 's'}
              </button>
            )}
          </div>
        )}
        {asking && client && <RequestDocumentsDialog client={client} task={task} open onOpenChange={setAsking} />}

        <div className="mt-4 flex flex-col gap-0.5 border-t border-line pt-3 pb-1">
          <Row label="Due" below={(isOpen(task.status) || moved) && <>
            {isOpen(task.status) && (
              <div className="mt-0.5 flex flex-wrap gap-1.5">
                {([['Today', today], ['Tomorrow', addDays(today, 1)], ['Next Monday', addDays(today, ((1 - weekday(today) + 7) % 7) || 7)], ['+1 week', addDays(task.dueDate < today ? today : task.dueDate, 7)]] as const).filter(([, d], i, all) => i !== 2 || d !== all[1][1]).map(([label, d]) => (
                  <button key={label} disabled={d === task.dueDate} onClick={() => void patchOccurrence(task.id, { dueDate: d }, `Due ${formatDate(d)}`)}
                    className="h-6 rounded-md border border-line px-2 text-caption font-medium text-ink-2 transition-colors hover:border-line-strong hover:bg-hover hover:text-ink disabled:opacity-40 pointer-coarse:h-8 pointer-coarse:px-2.5">
                    {label}
                  </button>
                ))}
              </div>
            )}
            {moved && (
              <p className="text-small text-ink-3">
                Moved from {formatDate(task.scheduledDueDate!)}; the schedule is unchanged.{' '}
                <button className="font-medium text-accent hover:underline" onClick={() => void patchOccurrence(task.id, { dueDate: task.scheduledDueDate! }, 'Back on the scheduled date')}>Reset</button>
              </p>
            )}
          </>}>
            <div className="flex max-w-full flex-wrap items-center">
              <DatePicker value={task.dueDate} today={today} onChange={(d) => d !== task.dueDate && void patchOccurrence(task.id, { dueDate: d }, `Due ${formatDate(d)}`)} trigger={
                <FieldButton quiet className={cn(FLUSH, 'font-medium')}>{formatDayLong(task.dueDate)}</FieldButton>
              } />
              {isOpen(task.status) && (
                <span className={cn('num text-small', task.dueDate < today ? 'font-medium text-danger' : task.dueDate === today ? 'font-medium text-accent-ink' : 'text-ink-3')}>
                  {relativeDue(task.dueDate, today).replace(/^./, (c) => c.toUpperCase())}
                </span>
              )}
            </div>
          </Row>
          <Row label="Priority">
            <Select quiet className={FLUSH} mark={<PriorityIcon priority={task.priority} />} aria-label="Priority" value={task.priority} onChange={(e) => void patchOccurrence(task.id, { priority: e.target.value as Occurrence['priority'] }, 'Saved')}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </Select>
          </Row>
          <Row label="Type">
            <Select quiet className={FLUSH} aria-label="Type" value={task.taskType} onChange={(e) => void patchOccurrence(task.id, { taskType: e.target.value as Occurrence['taskType'] }, 'Saved')}>
              {TASK_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
          </Row>
          {!task.scheduleId && (
            <Row label="Client">
              <Select quiet className={FLUSH} aria-label="Client" value={task.clientId} onChange={(e) => void patchOccurrence(task.id, { clientId: e.target.value }, 'Saved')}>
                {activeClients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Row>
          )}
          {schedule && (
            <Row label="Repeats">
              <p className="py-1 leading-snug">{describeRecurrence(schedule)}<span className="text-ink-3">, this one for {periodLabel(task.periodKey!)}</span>{' '}
                <button className="text-small font-medium text-accent hover:underline" onClick={() => ui.openSchedule({ mode: 'edit', id: schedule.id })}>Open schedule</button></p>
            </Row>
          )}
          {!schedule && taskPeriod(task) && <Row label="Period">{taskPeriod(task)}</Row>}
          {isOpen(task.status) && (
            <Row label="Notify">
              <ReminderPicker quiet className={FLUSH} kind="days" value={task.notifyDays} disabled={!repo.notify}
                inherited={schedule?.notifyDays ?? notifySettings(snap.workspace.settings.notifications).taskDays}
                inheritedFrom={schedule?.notifyDays ? 'its schedule' : 'Settings'}
                onChange={(v) => void patchOccurrence(task.id, { notifyDays: v }, v === null ? 'Using the default notifications' : 'Notifications saved')} />
            </Row>
          )}
          {repo.flow && (isOpen(task.status) || task.plannedOn) && <Row label="Time"><PlannedTime task={task} /></Row>}
          <Row label="Tags">
            <Input quiet aria-label="Tags, separated by commas" placeholder="Add tags, separated by commas" value={tags} onChange={(e) => setTags(e.target.value)} onBlur={saveTags}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={cn(FLUSH, 'w-[calc(100%+10px)]')} />
          </Row>
          {repo.flow && <Steps task={task} />}
          {task.status === 'waiting' && task.waitingSince && (
            <Row label="Waiting since"><span className="num">{formatTimestamp(task.waitingSince)}<span className="text-ink-3"> · {waitedDays(task.waitingSince, today)}</span></span></Row>
          )}
          {task.completedAt && <Row label="Completed"><span className="num">{formatTimestamp(task.completedAt)}</span></Row>}
        </div>

        {repo.current && (
          <div className="mt-3 border-t border-line pt-4">
            <ChecklistEditor items={task.checklist} onChange={(checklist) => void patchOccurrence(task.id, { checklist })} />
            {isOpen(task.status) && progressOf(task.checklist).complete && (
              <div className="mt-2 flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-small text-ok">
                <Check className="size-4" /> Every step is ticked.
                <button className="ml-auto font-medium underline-offset-2 hover:underline" onClick={() => void patchOccurrence(task.id, { status: 'done' }, 'Marked done')}>Mark the task done</button>
              </div>
            )}
          </div>
        )}

        <div className="mt-5">
          <label htmlFor="task-notes" className={cn('mb-2 block', section)}>Notes</label>
          <Textarea id="task-notes" rows={4} maxLength={10000} placeholder="What you’re waiting for, what was agreed, links…" value={notes} className="[field-sizing:content]"
            onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} />
        </div>

        <div className="mt-6">
          <h3 className={cn('mb-2', section)}>History</h3>
          <ActivityList items={history} empty="No changes yet." />
        </div>
      </div>

      <Confirm open={confirm === 'delete'} onOpenChange={(o) => !o && setConfirm(null)} title="Delete this task?" confirmLabel="Delete task"
        body={<>“{task.title}” will be removed. This can’t be undone.</>}
        onConfirm={async () => { const ok = await run(async (r) => { await r.deleteOccurrence(task.id); return true; }, { success: 'Task deleted' }); if (ok) ui.openTask(null); }} />
      <Confirm open={confirm === 'cancel'} onOpenChange={(o) => !o && setConfirm(null)} title="Cancel this occurrence?" confirmLabel="Cancel occurrence" tone="primary"
        body={<>The task for {periodLabel(task.periodKey ?? '')} is kept as cancelled, so the period stays accounted for and is not reported missing. The schedule itself is not changed.</>}
        onConfirm={() => patchOccurrence(task.id, { status: 'cancelled' }, 'Occurrence cancelled')} />
    </>
  );
}

/**
 * The chain a task is part of (lønnsgrunnlag → lønnskjøring → A-melding), and which step it comes after. A step that
 * comes after an open one isn't ready yet; finishing a step says which ones are ready next.
 */
function Steps({ task }: { task: Occurrence }) {
  const { snap, today, patchOccurrence } = useStore();
  const ui = useUI();
  const byId = new Map(snap.occurrences.map((o) => [o.id, o]));
  const chain = chainOf(task, snap.occurrences);
  const options = possibleSteps(task, snap.occurrences);
  const before = task.afterId ? byId.get(task.afterId) : undefined;
  const blocked = isOpen(task.status) ? waitingOn(task, byId) : null;
  return (
    <>
      {chain.length > 1 && (
        <Row label="Steps"><ol className="flex w-full flex-col py-1" aria-label="Steps in order">
          {chain.map((s, i) => {
            const here = s.id === task.id;
            const done = s.status === 'done', cancelled = s.status === 'cancelled';
            return (
              <li key={s.id} className="relative flex min-w-0 items-center gap-2 py-1 pl-0.5">
                {/* The line joining the steps. */}
                {i < chain.length - 1 && <span aria-hidden className="absolute top-[18px] bottom-[-6px] left-[8px] w-px bg-line-strong" />}
                <span aria-hidden className={cn('relative z-[1] flex size-[15px] shrink-0 items-center justify-center rounded-full border-[1.5px] bg-surface',
                  done ? 'border-ok bg-ok text-white' : cancelled ? 'border-dashed border-line-strong' : here ? 'border-accent' : 'border-line-strong')}>
                  {done && <Check className="size-2.5" strokeWidth={3.5} />}
                </span>
                {here ? <span className="min-w-0 flex-1 truncate text-body font-semibold">{s.title}</span>
                  : <button type="button" onClick={() => ui.openTask(s.id)} className={cn('min-w-0 flex-1 truncate text-left text-body hover:text-accent hover:underline', done || cancelled ? 'text-ink-3' : 'text-ink-2')}>{s.title}</button>}
                <span className={cn('num shrink-0 text-caption', isOpen(s.status) && s.dueDate < today ? 'text-danger' : 'text-ink-3')}>{formatDate(s.dueDate)}</span>
              </li>
            );
          })}
        </ol></Row>
      )}
      <Row label="Comes after">
        <Select quiet className={FLUSH} aria-label="Comes after" value={task.afterId ?? ''}
          onChange={(e) => void patchOccurrence(task.id, { afterId: e.target.value || null }, e.target.value ? 'Linked as the next step' : 'No longer comes after another step')}>
          <option value="">Nothing, it can start any time</option>
          {before && !options.some((o) => o.id === before.id) && <option value={before.id}>{before.title}</option>}
          {options.map((o) => <option key={o.id} value={o.id}>{o.title} · {formatDate(o.dueDate)}{isOpen(o.status) ? '' : ' (done)'}</option>)}
        </Select>
        {blocked && <p className="mb-2 text-small text-warn">Waiting for “{blocked.title}” to be done first.</p>}
      </Row>
    </>
  );
}

/** Time set aside for the task in the calendar: set it, move it, or clear it (the same as dragging it in the calendar). */
function PlannedTime({ task }: { task: Occurrence }) {
  const { today, patchOccurrence } = useStore();
  const set = (p: Pick<Occurrence, 'plannedOn' | 'plannedStart' | 'plannedEnd'>, msg: string) => void patchOccurrence(task.id, p, msg);
  if (!task.plannedOn || !task.plannedStart || !task.plannedEnd) {
    // The next half hour within working hours, today (or on the due date if that is later and today is past it).
    const nowMin = minutesNow();
    const start = Math.min(Math.max(Math.ceil((nowMin + 1) / 30) * 30, 8 * 60), 16 * 60);
    const day = nowMin >= 16 * 60 ? addDays(today, 1) : today;
    return (
      <FieldButton quiet empty className={FLUSH} onClick={() => set({ plannedOn: day, plannedStart: fromMinutes(start), plannedEnd: fromMinutes(start + 60) }, 'Time set aside. Move it in the calendar or here.')}>
        Set aside time…
      </FieldButton>
    );
  }
  const len = toMinutes(task.plannedEnd) - toMinutes(task.plannedStart);
  return (
    <div className="flex max-w-full flex-wrap items-center">
      <DatePicker value={task.plannedOn} today={today} onChange={(d) => d !== task.plannedOn && set({ plannedOn: d, plannedStart: task.plannedStart, plannedEnd: task.plannedEnd }, `Moved to ${formatDayLong(d)}`)} trigger={
        <FieldButton quiet className={FLUSH} aria-label={`Day: ${formatDayLong(task.plannedOn)}`}>{formatDayShort(task.plannedOn)}</FieldButton>
      } />
      <span className="num flex items-center"><Input quiet className={CLOCK} type="time" step={900} aria-label="Starts" defaultValue={task.plannedStart} key={`s${task.plannedStart}`}
        onBlur={(e) => {
          const v = e.target.value;
          if (!isTime(v) || v === task.plannedStart) return;
          // Moving the start keeps the length.
          set({ plannedOn: task.plannedOn, plannedStart: v, plannedEnd: fromMinutes(Math.min(toMinutes(v) + len, 23 * 60 + 59)) }, `Starts at ${v}`);
        }} />
      <span className="text-ink-3">–</span>
      <Input quiet className={CLOCK} type="time" step={900} aria-label="Ends" defaultValue={task.plannedEnd} key={`e${task.plannedEnd}`}
        onBlur={(e) => { const v = e.target.value; if (isTime(v) && v !== task.plannedEnd && v > task.plannedStart!) set({ plannedOn: task.plannedOn, plannedStart: task.plannedStart, plannedEnd: v }, `Ends at ${v}`); }} /></span>
      <button type="button" onClick={() => set({ plannedOn: null, plannedStart: null, plannedEnd: null }, 'Time no longer set aside')}
        className="h-8 rounded-md px-2 text-small font-medium text-ink-3 hover:bg-hover hover:text-danger">Clear</button>
    </div>
  );
}

