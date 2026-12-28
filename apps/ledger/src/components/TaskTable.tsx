import { memo, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { NewTaskDefaults } from './ui-state';
import { CalendarClock, Check, ChevronRight, Clock, CornerDownLeft, Link2, MoreHorizontal, Plus, Repeat, RotateCcw, Sun, Copy } from 'lucide-react';
import { waitingOn } from '../lib/chains';
import { ChecklistBadge } from './Checklist';
import { QuickAdd } from './QuickAdd';
import { addDays, localISODate, weekday, type ISODate } from '../lib/dates';
import { dueGroup, type DueGroup } from '../lib/dueGroups';
import { formatDayShort, formatDue } from '../lib/format';
import { PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels';
import { shortPeriod, taskPeriod } from '../lib/recurrence';
import type { Client, Occurrence, TaskStatus } from '../lib/types';
import { isOpen, PRIORITIES } from '../lib/types';
import { useStore } from '../data/store';
import { ClientAvatar } from '../ui/avatar';
import { DueDate, PriorityIcon, PriorityLabel, StatusIcon, StatusPicker, Tag } from '../ui/badges';
import { cn } from '../ui/cn';
import { DatePicker } from '../ui/datepicker';
import { Menu, MenuItem, MenuSeparator } from '../ui/overlay';
import { useUI } from './ui-state';
import { compareNames } from '../lib/names';

/** 'day' groups by due date, 'completed' by when the work was finished. */
export type GroupBy = 'none' | 'day' | 'client' | 'status' | 'completed';

const nextMonday = (today: ISODate) => addDays(today, ((1 - weekday(today) + 7) % 7) || 7);

/** The quick moves people make all day, shared by the row menu and the keyboard. */
export function useTaskActions() {
  const { patchOccurrence, today, run } = useStore();
  const ui = useUI();
  return {
    /** A one-off copy of the task (not linked to its schedule), with the checklist unticked; opens it. */
    duplicate: async (t: Occurrence) => {
      const copy = await run((r) => r.createOccurrence({
        clientId: t.clientId, scheduleId: null, title: t.title, description: t.description, taskType: t.taskType, periodKey: null, periodStart: null,
        periodEnd: null, dueDate: t.dueDate, scheduledDueDate: null, status: 'todo', priority: t.priority, tags: t.tags,
        checklist: t.checklist.map((i) => ({ ...i, done: false })),
      }), { success: 'Duplicated' });
      if (copy) ui.openTask(copy.id);
    },
    toggleDone: (t: Occurrence) => patchOccurrence(t.id, { status: t.status === 'done' ? 'todo' : 'done' }, t.status === 'done' ? 'Reopened' : `Done: ${t.title}`),
    waiting: (t: Occurrence) => patchOccurrence(t.id, { status: t.status === 'waiting' ? 'todo' : 'waiting' }, t.status === 'waiting' ? 'No longer waiting' : 'Waiting for client'),
    moveTo: (t: Occurrence, d: ISODate) => (d === t.dueDate ? Promise.resolve(true) : patchOccurrence(t.id, { dueDate: d }, `Moved to ${formatDue(d, today).toLowerCase()}`)),
    tomorrow: addDays(today, 1),
    nextMonday: nextMonday(today),
    nextWeek: addDays(today, 7),
  };
}

export function CompleteToggle({ task }: { task: Occurrence }) {
  const { toggleDone } = useTaskActions();
  const [completing, setCompleting] = useState(false);
  const done = task.status === 'done' || completing;
  return (
    <button
      aria-label={task.status === 'done' ? `Reopen “${task.title}”` : `Mark “${task.title}” done`}
      aria-pressed={task.status === 'done'}
      onClick={(e) => {
        e.stopPropagation();
        if (task.status === 'done') { void toggleDone(task); return; }
        // A short moment to see the tick before the row leaves an open-tasks list.
        setCompleting(true);
        window.setTimeout(() => { void toggleDone(task).finally(() => setCompleting(false)); }, 280);
      }}
      className={cn(
        // A larger invisible hit area than the 18px circle, for fingers.
        'group/check relative flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] before:absolute before:-inset-2.5 before:content-[\'\'] transition-[background-color,border-color,transform] duration-150',
        done ? 'border-ok bg-ok text-surface' : task.status === 'cancelled' ? 'border-dashed border-control' : 'border-control hover:border-ok hover:bg-ok-soft',
      )}
    >
      {completing && <>
        <span aria-hidden className="absolute inset-0 animate-check-pop rounded-full bg-ok" />
        <span aria-hidden className="pointer-events-none absolute inset-0 animate-ring-out rounded-full border-2 border-ok" />
      </>}
      <Check className={cn('relative size-3 transition-opacity', done ? 'opacity-100' : 'text-ok opacity-0 group-hover/check:opacity-100')} strokeWidth={3} />
    </button>
  );
}

function RowMenu({ task }: { task: Occurrence }) {
  const ui = useUI();
  const a = useTaskActions();
  const open = isOpen(task.status);
  return (
    <Menu align="end" label={`Actions for “${task.title}”`} trigger={
      <button onClick={(e) => e.stopPropagation()} aria-label={`Actions for “${task.title}”`}
        className="flex size-7 items-center justify-center rounded-md text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-ink/[0.06] hover:text-ink focus-visible:opacity-100 data-[state=open]:bg-ink/[0.06] data-[state=open]:opacity-100 max-sm:opacity-100">
        <MoreHorizontal className="size-4" />
      </button>
    }>
      <MenuItem shortcut="D" onSelect={() => void a.toggleDone(task)}>{task.status === 'done' ? <><RotateCcw /> Reopen</> : <><Check /> Mark done</>}</MenuItem>
      {open && <MenuItem shortcut="W" onSelect={() => void a.waiting(task)}><Clock /> {task.status === 'waiting' ? 'No longer waiting' : 'Waiting for client'}</MenuItem>}
      {open && <>
        <MenuSeparator />
        <MenuItem shortcut="T" onSelect={() => void a.moveTo(task, a.tomorrow)}><Sun /> Tomorrow</MenuItem>
        <MenuItem onSelect={() => void a.moveTo(task, a.nextMonday)}><CalendarClock /> Next Monday · {formatDayShort(a.nextMonday)}</MenuItem>
        <MenuItem onSelect={() => void a.moveTo(task, addDays(task.dueDate < a.tomorrow ? a.tomorrow : task.dueDate, 7))}><CalendarClock /> One week later</MenuItem>
      </>}
      <MenuSeparator />
      <MenuItem onSelect={() => void a.duplicate(task)}><Copy /> Duplicate</MenuItem>
      <MenuItem shortcut="↵" onSelect={() => ui.openTask(task.id)}><CornerDownLeft /> Open details</MenuItem>
    </Menu>
  );
}

/** "after Lønnskjøring": the step a task waits for. */
function AfterChip({ title }: { title: string }) {
  return (
    <span className="inline-flex min-w-0 shrink items-center gap-1 text-caption text-ink-3" title={`Comes after “${title}”, which isn’t done yet`}>
      <Link2 className="size-3 shrink-0" /><span className="truncate">after {title}</span>
    </span>
  );
}

/** Holding a finger on a row selects it (there is no hover on a phone to show the tick boxes with). */
function useLongPress(onHold: (() => void) | undefined) {
  const timer = useRef(0), held = useRef(false), from = useRef({ x: 0, y: 0 });
  const stop = () => window.clearTimeout(timer.current);
  return {
    held,
    on: onHold ? {
      onPointerDown: (e: PointerEvent) => {
        held.current = false;
        if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('button,input')) return;
        from.current = { x: e.clientX, y: e.clientY };
        stop();
        timer.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(8); onHold(); }, 450);
      },
      onPointerMove: (e: PointerEvent) => { if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8) stop(); },
      onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    } : {},
  };
}

const Row = memo(function Row({ task, client, today, showClient, stacked, hideDue, current, checked, selecting, onCheck, waitsFor }: {
  task: Occurrence; client: Client | undefined; today: ISODate; showClient: boolean; stacked?: boolean; hideDue?: boolean; current: boolean;
  /** The title of the open step this task comes after: it isn't ready yet. */
  waitsFor?: string;
  checked?: boolean;
  /** Something in the list is selected: every row shows its tick box, and on a phone a tap selects instead of opening. */
  selecting?: boolean;
  onCheck?: (id: string, range: boolean) => void;
}) {
  const ui = useUI();
  const { patchOccurrence } = useStore();
  const open = isOpen(task.status);
  const full = taskPeriod(task), period = full && shortPeriod(full, today);
  const press = useLongPress(onCheck && (() => onCheck(task.id, false)));
  const title = <span className={cn('truncate text-body', open ? 'font-medium' : 'text-ink-3', task.status === 'cancelled' && 'line-through', waitsFor && 'text-ink-2')}>{task.title}</span>;
  const due = <DueDate date={task.dueDate} today={today} open={open} />;
  // Where the priority has no column of its own, a high one still shows, beside the title.
  const mark = open && (task.priority === 'high' || task.priority === 'urgent') && (
    <span role="img" aria-label={`${PRIORITY_LABEL[task.priority]} priority`} title={`${PRIORITY_LABEL[task.priority]} priority`} className="hidden shrink-0 @max-2xl:inline-flex"><PriorityIcon priority={task.priority} /></span>
  );
  const under = [showClient && client?.name, period].filter(Boolean).join(' · ');
  return (
    <tr
      tabIndex={0}
      data-task={task.id}
      {...press.on}
      onContextMenu={(e) => { if (press.held.current) e.preventDefault(); }}
      onClick={(e) => {
        if (press.held.current) { press.held.current = false; return; }
        if (onCheck && (e.metaKey || e.ctrlKey || e.shiftKey)) { onCheck(task.id, e.shiftKey); return; }
        if (onCheck && selecting && window.matchMedia('(hover: none)').matches) { onCheck(task.id, false); return; }
        ui.openTask(task.id);
      }}
      data-selected={current || checked || undefined}
      aria-selected={checked}
      className={cn('group cursor-default [-webkit-touch-callout:none] pointer-coarse:select-none', stacked ? 'h-(--row-h-stacked)' : 'h-(--row-h)', 'border-b border-line/70 last:border-b-0 outline-none transition-colors duration-75 hover:bg-hover/70 focus-visible:bg-accent-soft/40 focus-visible:shadow-[inset_2px_0_0_var(--c-accent)] data-[selected]:bg-accent-soft/60')}
    >
      {onCheck && (
        <td className={cn('w-8 pl-3', !selecting && 'col-sm')} onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" tabIndex={-1} aria-label={`Select “${task.title}”`} checked={!!checked}
            onChange={(e) => onCheck(task.id, (e.nativeEvent as MouseEvent).shiftKey)}
            className={cn('grid', checked || selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')} />
        </td>
      )}
      <td className={cn('w-[42px]', onCheck ? 'sm:w-9 sm:pl-1.5' : '', 'max-sm:pl-3', !onCheck && 'pl-3')}><CompleteToggle task={task} /></td>
      <td className="max-w-0 py-1.5 pr-3">
        {stacked ? (
          <div className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              {title}{mark}
              {open && <ChecklistBadge items={task.checklist} />}
              {waitsFor && <AfterChip title={waitsFor} />}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-small text-ink-3">
              {/* In a narrow card the due date moves here from its own column. */}
              {!hideDue && <span className="hidden shrink-0 @max-sm:inline">{due}</span>}
              <span className="truncate">{under}</span>
            </span>
          </div>
        ) : <>
        <div className="flex min-w-0 items-center gap-2.5">
          {title}{mark}
          {open && <ChecklistBadge items={task.checklist} />}
          {waitsFor && <AfterChip title={waitsFor} />}
          {period && (
            <span className={cn('inline-flex shrink-0 items-center gap-1 text-caption text-ink-3', showClient ? '@max-[60rem]:hidden' : '@max-3xl:hidden')} title={task.periodKey ? `${full}, from a recurring schedule` : `For ${full}`}>
              {task.periodKey && <Repeat className="size-3" />}{period}
            </span>
          )}
          {/* Tags give way before the title does: one that doesn't fit wraps out of sight instead of being cut in half. */}
          {task.tags.length > 0 && <span className="hidden h-[18px] min-w-0 shrink-[1000] flex-wrap gap-x-1 gap-y-2 overflow-hidden xl:flex"><i className="-mr-1 h-full w-0" />{task.tags.slice(0, 2).map((t) => <Tag key={t}>{t}</Tag>)}</span>}
        </div>
        {/* Where there is no room for it beside the title, the client (or the period) goes under it; on a phone the due date does too. */}
        <div className={cn('flex min-w-0 items-center gap-1.5 text-small text-ink-3', showClient ? '@min-[60rem]:hidden' : '@3xl:hidden')}>
          <span className="shrink-0 sm:hidden">{due}</span>
          {/* The period would be cut to a letter there, unless the client goes without saying. */}
          {under && <span className="truncate"><span className="sm:hidden">· </span>{showClient ? client?.name : period}{showClient && period && <span className="max-sm:hidden"> · {period}</span>}</span>}
        </div>
        </>}
      </td>
      {showClient && !stacked && (
        <td className="col-wide w-[19%] max-w-0 pr-3">
          <span className="block truncate text-body text-ink-2">{client?.name ?? 'Unknown client'}</span>
        </td>
      )}
      <td className={cn('w-37 pr-3', hideDue ? 'w-0 p-0 [&>*]:hidden' : stacked ? '@max-sm:p-0 @max-sm:[&>*]:hidden' : 'col-sm')} onClick={(e) => e.stopPropagation()}>
        <DatePicker
          value={task.dueDate}
          today={today}
          onChange={(d) => { if (d !== task.dueDate) void patchOccurrence(task.id, { dueDate: d }, 'Due date changed'); }}
          trigger={<button tabIndex={-1} aria-label={`Due ${task.dueDate}. Change due date`} className="-mx-1.5 flex h-6 items-center rounded-md px-1.5 hover:bg-ink/[0.06] data-[state=open]:bg-ink/[0.06]">{due}</button>}
        />
      </td>
      <td className={cn(stacked ? 'pr-3 @max-2xl:p-0 @max-2xl:[&>*]:hidden' : 'col-mid w-22 pr-3')} onClick={(e) => e.stopPropagation()}>
        <Menu label={`Priority: ${PRIORITY_LABEL[task.priority]}. Change priority`} trigger={
          <button tabIndex={-1} className="-mx-1.5 flex h-6 min-w-10 items-center rounded-md px-1.5 hover:bg-ink/[0.06] data-[state=open]:bg-ink/[0.06]">
            {task.priority === 'normal' ? <span className="text-small text-ink-3 opacity-0 group-hover:opacity-100">Set</span> : <PriorityLabel priority={task.priority} compact />}
          </button>
        }>
          {PRIORITIES.map((p) => <MenuItem key={p} checked={p === task.priority} onSelect={() => p !== task.priority && void patchOccurrence(task.id, { priority: p }, `Priority: ${PRIORITY_LABEL[p]}`)}><PriorityLabel priority={p} /></MenuItem>)}
        </Menu>
      </td>
      <td className={cn(stacked ? 'pr-1 @max-xl:p-0 @max-xl:[&>*]:hidden' : 'col-sm w-29 pr-1')} onClick={(e) => e.stopPropagation()}>
        <StatusPicker plain status={task.status} onChange={(s) => void patchOccurrence(task.id, { status: s }, 'Status updated')} />
      </td>
      <td className="w-10 pr-2" onClick={(e) => e.stopPropagation()}><RowMenu task={task} /></td>
    </tr>
  );
});

const STATUS_ORDER: TaskStatus[] = ['in_progress', 'todo', 'waiting', 'done', 'cancelled'];

interface Group {
  key: string; label: string | null; detail?: string; status?: TaskStatus; client?: Client; late?: boolean; tasks: Occurrence[];
  /** What a task added inside this group gets: its client, its day, or its status. */
  adds: (NewTaskDefaults & { status?: TaskStatus }) | null;
}

function groupTasks(tasks: Occurrence[], by: GroupBy, today: ISODate, clientById: Map<string, Client>): Group[] {
  if (by === 'none' || !tasks.length) return [{ key: 'all', label: null, tasks, adds: null }];
  const lists = new Map<string, Occurrence[]>();
  const days = new Map<string, DueGroup>();
  const keyOf = (t: Occurrence) => {
    if (by === 'client') return t.clientId;
    if (by === 'status') return t.status;
    const g = by === 'completed' && t.completedAt ? dueGroup(localISODate(new Date(t.completedAt)), today) : dueGroup(t.dueDate, today, isOpen(t.status));
    days.set(g.key, g);
    return g.key;
  };
  for (const t of tasks) {
    const k = keyOf(t);
    const list = lists.get(k);
    if (list) list.push(t); else lists.set(k, [t]);
  }
  const keys = [...lists.keys()];
  if (by === 'client') keys.sort((a, b) => compareNames(clientById.get(a)?.name ?? '', clientById.get(b)?.name ?? ''));
  else if (by === 'status') keys.sort((a, b) => STATUS_ORDER.indexOf(a as TaskStatus) - STATUS_ORDER.indexOf(b as TaskStatus));
  // By due date the soonest comes first; by when work was finished, the latest.
  else keys.sort((a, b) => (days.get(a)!.from < days.get(b)!.from ? -1 : 1) * (by === 'completed' ? -1 : 1));
  return keys.map((k) => {
    const list = lists.get(k)!;
    if (by === 'client') return { key: k, label: clientById.get(k)?.name ?? 'Unknown client', client: clientById.get(k), tasks: list, adds: { clientId: k } };
    if (by === 'status') return { key: k, label: STATUS_LABEL[k as TaskStatus], status: k as TaskStatus, tasks: list, adds: isOpen(k as TaskStatus) ? { status: k as TaskStatus } : null };
    const g = days.get(k)!;
    return { key: k, label: g.label, detail: g.detail, late: k === 'overdue', tasks: list, adds: by === 'day' && g.due ? { dueDate: g.due } : null };
  });
}

/** Arrow keys move between rows; Enter opens; D done, W waiting, T tomorrow; X selects (where selection is on). */
function useRowKeys(tasks: Occurrence[], onCheck?: (id: string, range: boolean) => void) {
  const ui = useUI();
  const a = useTaskActions();
  return (e: KeyboardEvent<HTMLTableSectionElement>) => {
    const row = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-task]');
    if (!row || e.target !== row || e.metaKey || e.ctrlKey || e.altKey) return;
    const task = tasks.find((t) => t.id === row.dataset.task);
    if (!task) return;
    const rows = [...row.closest('table')!.querySelectorAll<HTMLTableRowElement>('tr[data-task]')];
    const i = rows.indexOf(row);
    const key = e.key.toLowerCase();
    if (e.key === 'ArrowDown' || key === 'j') { e.preventDefault(); rows[Math.min(rows.length - 1, i + 1)]?.focus(); }
    else if (e.key === 'ArrowUp' || key === 'k') { e.preventDefault(); rows[Math.max(0, i - 1)]?.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); ui.openTask(task.id); }
    else if (key === 'd') { e.preventDefault(); (rows[i + 1] ?? rows[i - 1])?.focus(); void a.toggleDone(task); }
    else if (key === 'w' && isOpen(task.status)) { e.preventDefault(); void a.waiting(task); }
    else if (key === 't' && isOpen(task.status)) { e.preventDefault(); void a.moveTo(task, a.tomorrow); }
    else if (key === 'x' && onCheck) { e.preventDefault(); onCheck(task.id, e.shiftKey); }
  };
}

export function TaskTable({ tasks, showClient = true, stacked, hideDue, header = true, limit, groupBy = 'none', selection, addRow, collapsible = true }: {
  tasks: Occurrence[]; showClient?: boolean;
  /** Client and period under the title instead of in their own column, for narrow cards. */
  stacked?: boolean;
  /** Leave the due date out, where the card's heading already says it (Today). */
  hideDue?: boolean;
  header?: boolean; limit?: number; groupBy?: GroupBy;
  /** Show an "Add task" row at the top, pre-filled with these defaults. */
  addRow?: NewTaskDefaults; collapsible?: boolean;
  selection?: { selected: Set<string>; toggle: (id: string, range: boolean) => void; toggleAll: (ids: string[]) => void };
}) {
  const { clientById, today, snap } = useStore();
  const ui = useUI();
  const shown = limit ? tasks.slice(0, limit) : tasks;
  // For steps of a chain: the open step each task still waits for.
  const byId = useMemo(() => new Map(snap.occurrences.map((o) => [o.id, o])), [snap.occurrences]);
  const groups = groupTasks(shown, groupBy, today, clientById);
  const onKey = useRowKeys(shown, selection?.toggle);
  const cols = 6 + (showClient && !stacked ? 1 : 0) + (selection ? 1 : 0);
  const allChecked = !!selection && shown.length > 0 && shown.every((t) => selection.selected.has(t.id));
  const selecting = !!selection && selection.selected.size > 0;
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const fold = (k: string) => setFolded((f) => { const n = new Set(f); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  // One "Add task" row at the top; a group offers its own from its heading, so a long list isn't half "Add task" rows.
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const addIn = (k: string) => { setAdding((a) => new Set(a).add(k)); setFolded((f) => { const n = new Set(f); n.delete(k); return n; }); };
  return (
    <div className="@container">
      <table className="w-full table-fixed border-collapse">
        {/* Always rendered: a fixed-layout table takes its column widths from this first row. Without headers it is zero-height and only read by screen readers. */}
        <thead className={header ? 'max-sm:[&_tr]:!h-0 max-sm:[&_tr]:!border-0 max-sm:[&_th]:!p-0 max-sm:[&_th>*]:sr-only' : '[&_tr]:!h-0 [&_tr]:!border-0 [&_th]:!p-0 [&_th>*]:sr-only'}>
          <tr className={cn('h-9 border-b border-line bg-surface text-left text-caption font-medium text-ink-3 [&>th]:bg-surface', header && 'sticky top-[52px] z-10')}>
            {selection && (
              <th className={cn('w-8 pl-3', !selecting && 'col-sm')}>
                <input type="checkbox" aria-label="Select all" checked={allChecked} ref={(el) => { if (el) el.indeterminate = selecting && !allChecked; }} onChange={() => selection.toggleAll(shown.map((t) => t.id))} className="grid" />
              </th>
            )}
            <th className={cn('w-[42px]', selection && 'sm:w-9')}><span className="sr-only">Done</span></th>
            <th className="pr-3 font-medium"><span>Task</span></th>
            {showClient && !stacked && <th className="col-wide w-[19%] pr-3 font-medium"><span>Client</span></th>}
            <th className={cn('pr-3 font-medium', hideDue ? 'w-0 !p-0 [&>*]:sr-only' : stacked ? 'w-37 @max-sm:w-0 @max-sm:p-0' : 'col-sm w-37')}><span>Due</span></th>
            <th className={cn('pr-3 font-medium', stacked ? 'w-22 @max-2xl:w-0 @max-2xl:p-0' : 'col-mid w-22')}><span>Priority</span></th>
            <th className={cn('pr-1 font-medium', stacked ? 'w-29 @max-xl:w-0 @max-xl:p-0' : 'col-sm w-29')}><span>Status</span></th>
            <th className="w-10 pr-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        {addRow && (
          <tbody>
            <tr className="border-b border-line"><td colSpan={cols} className="p-0"><QuickAdd variant="row" clientId={addRow.clientId} dueDate={addRow.dueDate} className={selection && 'sm:pl-[26px]'} /></td></tr>
          </tbody>
        )}
        {groups.map((g) => (
          <tbody key={g.key} onKeyDown={onKey}>
            {g.label !== null && (
              <tr className="group/head">
                {/* The heading stays under the bar while its tasks scroll past, so a long group never loses its name. */}
                <th colSpan={cols} scope="rowgroup" className={cn('relative border-b border-line bg-band p-0 text-left text-small font-semibold text-ink', header && 'sticky top-[52px] z-[9] sm:top-[88px]')}>
                  {(() => {
                    const inner = <>
                      {g.status && <StatusIcon status={g.status} />}
                      {g.client && <ClientAvatar id={g.client.id} name={g.client.name} size="xs" />}
                      <span className={g.late ? 'text-danger' : undefined}>{g.label}</span>
                      <span className="num font-normal text-ink-3">{g.tasks.length}</span>
                      {g.detail && <span className="num font-normal text-ink-3 before:mr-2 before:content-['·']">{g.detail}</span>}
                    </>;
                    return collapsible ? (
                      <button onClick={() => fold(g.key)} aria-expanded={!folded.has(g.key)} className="flex h-9 w-full items-center gap-2 pl-3 text-left hover:bg-hover/60">
                        <ChevronRight className={cn('size-3.5 shrink-0 text-ink-3 transition-transform', !folded.has(g.key) && 'rotate-90')} />{inner}
                      </button>
                    ) : <span className="flex h-8 items-center gap-2 pl-3">{inner}</span>;
                  })()}
                  {addRow && g.adds && !adding.has(g.key) && (
                    <button onClick={() => addIn(g.key)} aria-label={`Add a task to ${g.label}`}
                      className="absolute top-1/2 right-2 z-[1] flex h-7 -translate-y-1/2 items-center gap-1 rounded-md px-2 text-small font-medium text-ink-3 opacity-0 transition-opacity group-hover/head:opacity-100 hover:bg-ink/[0.06] hover:text-ink focus-visible:opacity-100 max-sm:opacity-100">
                      <Plus className="size-3.5" /> Add
                    </button>
                  )}
                </th>
              </tr>
            )}
            {addRow && g.adds && !folded.has(g.key) && adding.has(g.key) && (
              <tr className="border-b border-line">
                <td colSpan={cols} className="p-0">
                  <QuickAdd variant="row" autoFocus clientId={g.adds.clientId ?? addRow.clientId} dueDate={g.adds.dueDate ?? addRow.dueDate} status={g.adds.status} className={selection && 'sm:pl-[26px]'} />
                </td>
              </tr>
            )}
            {!folded.has(g.key) && g.tasks.map((t) => (
              <Row key={t.id} task={t} client={clientById.get(t.clientId)} today={today} showClient={showClient} stacked={stacked} hideDue={hideDue} current={ui.taskId === t.id}
                waitsFor={isOpen(t.status) ? waitingOn(t, byId)?.title : undefined}
                checked={selection?.selected.has(t.id)} selecting={selecting} onCheck={selection?.toggle} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
