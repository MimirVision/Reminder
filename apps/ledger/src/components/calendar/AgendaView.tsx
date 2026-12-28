// The month as a list, day by day: meetings and time set aside at their times, then every task due that day with its
// client, type and state, ticked off right there. Days with nothing on them are left out. Opens at today.
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { CalendarCheck, ChevronRight, MapPin } from 'lucide-react';
import { useStore } from '../../data/store';
import { addDays, type ISODate } from '../../lib/dates';
import { formatDate, formatDayLong, formatDayName } from '../../lib/format';
import { typeColor } from '../../lib/insights';
import { STATUS_LABEL, TYPE_LABEL } from '../../lib/labels';
import { isOpen, type Meeting, type Occurrence } from '../../lib/types';
import { ClientAvatar } from '../../ui/avatar';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { EmptyState } from '../../ui/states';
import { CompleteToggle } from '../TaskTable';
import { useUI } from '../ui-state';

interface DayProps { day: ISODate; today: ISODate; tasks: Occurrence[]; meetings: Meeting[]; blocks: Occurrence[] }

// Every row has the same columns, so times, titles, clients and states line up down the whole list.
const ROW = 'flex min-h-(--row-h) items-center gap-3 px-[18px] py-1.5 hover:bg-hover/60';
const WHEN = 'flex w-[84px] shrink-0 items-center';
const WHO = 'min-w-0 truncate text-small text-ink-2 sm:flex sm:w-52 sm:shrink-0 sm:items-center sm:gap-2';
const LAST = 'w-32 shrink-0 text-right text-small';

export function AgendaDay({ day: d, today, tasks, meetings, blocks, anchor }: DayProps & { anchor?: Ref<HTMLElement> }) {
  const ui = useUI();
  const { clientById } = useStore();
  const [showDone, setShowDone] = useState(false);
  const timed = [
    ...meetings.map((m) => ({ key: m.id, start: m.start, end: m.end, title: m.title, client: m.clientId ? clientById.get(m.clientId) : null, where: m.location, block: false, open: () => ui.openMeeting({ mode: 'edit', id: m.id }) })),
    ...blocks.map((b) => ({ key: `b${b.id}`, start: b.plannedStart!, end: b.plannedEnd!, title: b.title, client: clientById.get(b.clientId), where: '', block: true, open: () => ui.openTask(b.id) })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const open = tasks.filter((t) => isOpen(t.status)).length, done = tasks.length - open;
  const near = d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : d === addDays(today, -1) ? 'Yesterday' : null;
  return (
    <Card as="section" ref={anchor} aria-label={formatDayLong(d)} className="scroll-mt-[68px]">
      <header className="sticky top-[52px] z-10 flex h-11 items-center gap-2 border-b border-line bg-surface px-[18px]">
        <h3 className="truncate text-body font-semibold">{near === 'Today' && <span className="mr-2 inline-block size-2 rounded-full bg-accent align-[1px]" />}{formatDayName(d)}</h3>
        {near && <span className={cn('text-small', d === today ? 'font-medium text-accent-ink' : 'text-ink-3')}>{near}</span>}
        <span className="num ml-auto shrink-0 text-small text-ink-3 max-sm:hidden">
          {[meetings.length && `${meetings.length} meeting${meetings.length === 1 ? '' : 's'}`, open && `${open} due`].filter(Boolean).join(' · ')}
        </span>
      </header>
      {!timed.length && !tasks.length && <p className="px-[18px] py-5 text-small text-ink-3">Nothing due and no meetings.</p>}
      <ul className="divide-y divide-line/70">
        {timed.map((x) => (
          <li key={x.key}>
            <button onClick={x.open} className={cn(ROW, 'w-full text-left')}>
              <span className={cn(WHEN, 'num text-small text-ink-2')}>{x.start}–{x.end}</span>
              <span aria-hidden className={cn('h-5 shrink-0', x.block ? 'border-l-[3px] border-dotted border-ink-3/70' : 'w-[3px] rounded-full bg-accent')} />
              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 truncate text-body font-medium sm:flex-1">{x.block && <span className="font-normal text-ink-3">Time for </span>}{x.title}</span>
                <span className={WHO}>{x.client ? <><ClientAvatar id={x.client.id} name={x.client.name} size="xs" className="max-sm:hidden" /><span className="truncate">{x.client.name}</span></> : <span className="text-ink-3">Internal</span>}</span>
              </span>
              <span className="hidden w-32 shrink-0 items-center gap-1 text-small text-ink-3 sm:flex lg:w-[236px]">{x.where && <><MapPin className="size-3 shrink-0" /><span className="truncate">{x.where}</span></>}</span>
            </button>
          </li>
        ))}
        {tasks.filter((t) => isOpen(t.status) || showDone).map((t) => {
          const overdue = isOpen(t.status) && t.dueDate < today, client = clientById.get(t.clientId);
          return (
            <li key={t.id} className={ROW}>
              <span className={cn(WHEN, 'max-sm:w-auto')}><CompleteToggle task={t} /></span>
              <span aria-hidden className="h-5 w-[3px] shrink-0 rounded-full" style={{ background: typeColor(t.taskType) }} />
              <button onClick={() => ui.openTask(t.id)} className="flex min-w-0 flex-1 flex-col text-left sm:flex-row sm:items-center sm:gap-3">
                <span className={cn('min-w-0 truncate text-body sm:flex-1', isOpen(t.status) ? 'font-medium' : 'text-ink-3', t.status === 'cancelled' && 'line-through')}>{t.title}</span>
                <span className={WHO}>{client && <ClientAvatar id={client.id} name={client.name} size="xs" className="max-sm:hidden" />}<span className="truncate">{client?.name}</span></span>
              </button>
              <span className="hidden w-24 shrink-0 text-small text-ink-3 lg:block">{TYPE_LABEL[t.taskType]}</span>
              <span className={cn(LAST, 'max-sm:w-auto', overdue ? 'text-danger' : t.status === 'waiting' ? 'text-warn' : 'text-ink-3')}>
                {overdue ? 'Overdue' : STATUS_LABEL[t.status]}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Finished work folds away, so what is still to do stands out. */}
      {done > 0 && (
        <button onClick={() => setShowDone(!showDone)} aria-expanded={showDone}
          className={cn('flex h-9 w-full items-center gap-2 px-[18px] text-left text-small text-ink-3 hover:bg-hover/60 hover:text-ink', (open > 0 || timed.length > 0) && 'border-t border-line/70')}>
          <ChevronRight className={cn('size-3.5 transition-transform', showDone && 'rotate-90')} />{done} done
        </button>
      )}
    </Card>
  );
}

export function AgendaView({ days, today, byDay, meetingsOn, blocksOn }: {
  days: ISODate[]; today: ISODate; byDay: Map<ISODate, Occurrence[]>; meetingsOn: (d: ISODate) => Meeting[]; blocksOn: (d: ISODate) => Occurrence[];
}) {
  const shown = days.filter((d) => (byDay.get(d)?.length ?? 0) + meetingsOn(d).length + blocksOn(d).length > 0);
  const todayRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => { todayRef.current?.scrollIntoView({ block: 'start' }); }, [days[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown.length) return <Card><EmptyState icon={CalendarCheck} title="Nothing this month" body={`No tasks are due and no meetings are booked from ${formatDate(days[0])}.`} /></Card>;
  // Today, or the first day after it that has something on it, is where the list opens.
  const anchor = shown.find((d) => d >= today);
  return (
    <div className="flex flex-col gap-3.5">
      {shown.map((d) => <AgendaDay key={d} day={d} today={today} tasks={byDay.get(d) ?? []} meetings={meetingsOn(d)} blocks={blocksOn(d)} anchor={d === anchor ? todayRef : undefined} />)}
    </div>
  );
}
