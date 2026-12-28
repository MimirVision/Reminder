// Board view: the same tasks as the list, in status columns. Drag a card to change its status, the way work moves
// from "to do" to "waiting for client" to "done" through an accountant's day.
import { useState, type DragEvent } from 'react';
import { Plus } from 'lucide-react';
import { useStore } from '../data/store';
import { STATUS_LABEL } from '../lib/labels';
import { shortPeriod, taskPeriod } from '../lib/recurrence';
import { isOpen, type Occurrence, type TaskStatus } from '../lib/types';
import { ClientAvatar } from '../ui/avatar';
import { DueDate, PriorityIcon, StatusIcon } from '../ui/badges';
import { IconButton } from '../ui/button';
import { cn } from '../ui/cn';
import { ChecklistBadge } from './Checklist';
import { QuickAdd } from './QuickAdd';
import { CompleteToggle } from './TaskTable';
import { useUI } from './ui-state';

const COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'waiting', 'done'];

function Card({ task }: { task: Occurrence }) {
  const ui = useUI();
  const { clientById, today } = useStore();
  const open = isOpen(task.status);
  const client = clientById.get(task.clientId);
  const full = taskPeriod(task), period = full && shortPeriod(full, today);
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/ledger-task', task.id);
        e.dataTransfer.effectAllowed = 'move';
        // Faded where it came from, once the browser has taken its picture of the card.
        const el = e.currentTarget;
        requestAnimationFrame(() => el.classList.add('opacity-40'));
      }}
      onDragEnd={(e) => e.currentTarget.classList.remove('opacity-40')}
      onClick={() => ui.openTask(task.id)}
      onKeyDown={(e) => {
        // Only the card's own keys: Enter on the done button inside it is that button's business.
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ui.openTask(task.id); }
      }}
      className={cn(
        'group flex cursor-grab gap-2.5 rounded-[10px] border border-line bg-surface p-3 text-left shadow-card transition-[border-color,box-shadow,opacity] hover:border-line-strong hover:shadow-soft active:cursor-grabbing',
        ui.taskId === task.id && 'border-accent/60 ring-2 ring-accent/15',
      )}
    >
      <span className="mt-px" onClick={(e) => e.stopPropagation()}><CompleteToggle task={task} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn('text-body leading-snug font-semibold text-pretty', !open && 'font-normal text-ink-3')}>{task.title}</span>
        <span className="mt-1.5 flex min-w-0 items-center gap-1.5 text-small text-ink-3">
          {client && <ClientAvatar id={client.id} name={client.name} size="xs" />}
          <span className="truncate">{[client?.name, period].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="mt-2 flex items-center gap-2.5">
          <DueDate date={task.dueDate} today={today} open={open} />
          {open && <ChecklistBadge items={task.checklist} />}
          {(task.priority === 'high' || task.priority === 'urgent') && open && (
            <span className="ml-auto" title={task.priority === 'high' ? 'High priority' : 'Urgent'}><PriorityIcon priority={task.priority} /><span className="sr-only">{task.priority === 'high' ? 'High priority' : 'Urgent'}</span></span>
          )}
        </span>
      </span>
    </div>
  );
}

export function TaskBoard({ tasks, finished }: {
  tasks: Occurrence[];
  /** Work done lately, for the last column when the list itself only holds open tasks: a card dropped there stays in sight. */
  finished: Occurrence[];
}) {
  const { patchOccurrence } = useStore();
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [adding, setAdding] = useState<TaskStatus | null>(null);

  const drop = (e: DragEvent, status: TaskStatus) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/ledger-task');
    const t = tasks.find((x) => x.id === id) ?? finished.find((x) => x.id === id);
    if (t && t.status !== status) void patchOccurrence(id, { status }, `${STATUS_LABEL[status]}: ${t.title}`);
  };

  return (
    // On a phone the columns sit side by side and snap into place, one at a time.
    <div className="relative grid gap-3 max-md:-mx-4 max-md:snap-x max-md:snap-mandatory max-md:auto-cols-[86%] max-md:grid-flow-col max-md:overflow-x-auto max-md:px-4 max-md:pb-2 max-md:[scrollbar-width:none] md:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map((status) => {
        const own = tasks.filter((t) => t.status === status);
        const recent = status === 'done' && !own.length ? finished : [];
        const list = own.length ? own : recent;
        return (
          <section
            key={status}
            aria-label={STATUS_LABEL[status]}
            onDragOver={(e) => { if (e.dataTransfer.types.includes('text/ledger-task')) { e.preventDefault(); setOver(status); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((s) => (s === status ? null : s)); }}
            onDrop={(e) => drop(e, status)}
            className={cn('flex min-h-48 snap-center flex-col rounded-xl bg-well px-2 pb-2 transition-[background-color,box-shadow]', over === status && 'bg-accent-soft ring-2 ring-accent/30')}
          >
            {/* The heading stays under the bar while its cards scroll past. */}
            <header className={cn('z-[5] -mx-2 md:sticky md:top-[52px] flex h-11 items-center gap-2 rounded-t-xl pr-2 pl-3.5', over === status ? 'bg-accent-soft' : 'bg-well')}>
              <StatusIcon status={status} />
              <h3 className="text-body font-semibold">{STATUS_LABEL[status]}</h3>
              <span className="num text-small text-ink-3">{list.length || ''}</span>
              {recent.length > 0 && <span className="text-small text-ink-3">· last 7 days</span>}
              {status !== 'done' && <IconButton size="sm" className="ml-auto" label={`Add a task to ${STATUS_LABEL[status]}`} onClick={() => setAdding((a) => (a === status ? null : status))}><Plus /></IconButton>}
            </header>
            {adding === status && (
              <div className="mb-2 animate-pop-in overflow-clip rounded-[10px] border border-line bg-surface shadow-card">
                <QuickAdd variant="row" status={status} autoFocus />
              </div>
            )}
            <div className="flex flex-col gap-2">
              {list.map((t) => <Card key={t.id} task={t} />)}
              {!list.length && <p className="px-3 py-8 text-center text-small text-ink-3">{status === 'done' ? 'Drag a task here to finish it.' : 'Nothing here.'}</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
