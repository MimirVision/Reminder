import type { ReactNode } from 'react';
import { CheckCircle2, Circle, CircleDot, CircleSlash, Clock } from 'lucide-react';
import { diffDays, type ISODate } from '../lib/dates';
import { formatDue } from '../lib/format';
import { PRIORITY_LABEL, STATUS_LABEL, STATUS_SHORT } from '../lib/labels';
import type { Priority, TaskStatus } from '../lib/types';
import { cn } from './cn';
import { Menu, MenuItem } from './overlay';

export const STATUS_ICON: Record<TaskStatus, typeof Circle> = {
  todo: Circle, in_progress: CircleDot, waiting: Clock, done: CheckCircle2, cancelled: CircleSlash,
};
const STATUS_TONE: Record<TaskStatus, string> = {
  todo: 'text-ink-2', in_progress: 'text-info', waiting: 'text-warn', done: 'text-ok', cancelled: 'text-ink-3',
};
const STATUS_BG: Record<TaskStatus, string> = {
  todo: 'bg-sunken', in_progress: 'bg-info-soft', waiting: 'bg-warn-soft', done: 'bg-ok-soft', cancelled: 'bg-sunken',
};

export function StatusBadge({ status, short }: { status: TaskStatus; short?: boolean }) {
  const Icon = STATUS_ICON[status];
  return (
    <span className={cn('inline-flex h-[22px] items-center gap-1.5 rounded-full pr-2.5 pl-1.5 text-small font-medium whitespace-nowrap', STATUS_BG[status], STATUS_TONE[status])}>
      <Icon className="size-3.5" strokeWidth={2.2} />
      {short ? STATUS_SHORT[status] : STATUS_LABEL[status]}
    </span>
  );
}

/** The status's own mark, in its colour. */
export function StatusIcon({ status, className }: { status: TaskStatus; className?: string }) {
  const Icon = STATUS_ICON[status];
  return <Icon aria-hidden className={cn('size-3.5 shrink-0', status === 'todo' ? 'text-ink-3' : STATUS_TONE[status], className)} strokeWidth={2.2} />;
}

/** A status without the filled pill, for lists: there the icon's colour is enough, and forty pills are a lot of paint. */
export function StatusText({ status, short }: { status: TaskStatus; short?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-small whitespace-nowrap text-ink-2">
      <StatusIcon status={status} />
      {short ? STATUS_SHORT[status] : STATUS_LABEL[status]}
    </span>
  );
}

/** The status as a button that opens a menu to change it: a pill on its own, plain in a list. */
export function StatusPicker({ status, onChange, short = true, plain }: { status: TaskStatus; onChange: (s: TaskStatus) => void; short?: boolean; plain?: boolean }) {
  return (
    <Menu label={`Status: ${STATUS_LABEL[status]}. Change status`} trigger={plain
      ? <button className="-mx-1.5 flex h-6 items-center rounded-md px-1.5 hover:bg-ink/[0.06] data-[state=open]:bg-ink/[0.06]" onClick={(e) => e.stopPropagation()}><StatusText status={status} short={short} /></button>
      : <button className="rounded-full transition-shadow hover:ring-2 hover:ring-line-strong data-[state=open]:ring-2 data-[state=open]:ring-line-strong" onClick={(e) => e.stopPropagation()}><StatusBadge status={status} short={short} /></button>
    }>
      {(['todo', 'in_progress', 'waiting', 'done', 'cancelled'] as TaskStatus[]).map((s) => (
        <MenuItem key={s} onSelect={() => s !== status && onChange(s)} checked={s === status}>
          <span className={cn('flex', STATUS_TONE[s])}><StatusIcon status={s} className="!text-current" /></span>
          {STATUS_LABEL[s]}
        </MenuItem>
      ))}
    </Menu>
  );
}

/** Three rising bars, filled as far as the priority goes; urgent is a solid mark, so it never reads as just a bit more. */
export function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  if (priority === 'urgent') {
    return (
      <svg viewBox="0 0 16 16" aria-hidden className={cn('size-3.5 shrink-0 text-danger', className)}>
        <rect x="1" y="1" width="14" height="14" rx="4" fill="currentColor" />
        <path d="M8 4.4v4.4M8 11.5v.05" stroke="var(--c-surface)" strokeWidth="1.9" strokeLinecap="round" />
      </svg>
    );
  }
  const on = { high: 3, normal: 2, low: 1 }[priority];
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn('size-3.5 shrink-0', priority === 'high' ? 'text-warn' : 'text-ink-3', className)}>
      {[0, 1, 2].map((i) => <rect key={i} x={1.5 + i * 5} y={9.5 - i * 3.75} width="3" height={5 + i * 3.75} rx="1" fill="currentColor" opacity={i < on ? 1 : 0.25} />)}
    </svg>
  );
}

export function PriorityLabel({ priority, compact }: { priority: Priority; compact?: boolean }) {
  if (priority === 'normal' && compact) return <span className="sr-only">Normal priority</span>;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-small whitespace-nowrap', priority === 'urgent' ? 'font-medium text-danger' : priority === 'high' ? 'text-ink' : 'text-ink-2')}>
      <PriorityIcon priority={priority} />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/** A due date. Late ones say how late in words beside the date, so colour is never the only signal. */
export function DueDate({ date, today, open }: { date: ISODate; today: ISODate; open: boolean }) {
  const n = diffDays(date, today);
  const late = open && n < 0;
  return (
    <span className="num inline-flex items-baseline gap-1.5 text-small whitespace-nowrap">
      <span className={late ? 'text-danger' : open && n === 0 ? 'font-medium text-accent-ink' : open ? 'text-ink-2' : 'text-ink-3'}>{formatDue(date, today)}</span>
      {late && n < -1 && <span className="text-caption text-ink-3">{-n}d late</span>}
      {late && n === -1 && <span className="sr-only">overdue</span>}
    </span>
  );
}

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'danger' | 'warn' | 'ok' | 'info'; className?: string }) {
  const tones = {
    neutral: 'bg-sunken text-ink-2', accent: 'bg-accent-soft text-accent-ink', danger: 'bg-danger-soft text-danger',
    warn: 'bg-warn-soft text-warn', ok: 'bg-ok-soft text-ok', info: 'bg-info-soft text-info',
  };
  return <span className={cn('inline-flex h-5 items-center gap-1 rounded-full px-2 text-caption font-medium whitespace-nowrap [&_svg]:size-3', tones[tone], className)}>{children}</span>;
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="inline-flex h-[18px] items-center rounded border border-line px-1.5 text-caption text-ink-3">{children}</span>;
}
