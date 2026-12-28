// Small pieces the årsoppgjør screens share: how a step's state looks, the risk, a card with a line of explanation.
import type { ReactNode } from 'react';
import { Check, Circle, CircleDashed, Minus } from 'lucide-react';
import { formatDate, formatDayShort, getLocale } from '../../lib/format';
import { parts, type ISODate } from '../../lib/dates';
import { formLabel, type CompanyForm, type MilestoneState, type MilestoneView, type RiskLevel } from '../../lib/yearEnd';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';

export const STATE_LABEL: Record<MilestoneState, string> = { todo: 'To do', doing: 'In progress', done: 'Done', na: 'Not applicable' };
export const RISK_LABEL: Record<RiskLevel, string> = { ok: 'On track', watch: 'Keep an eye on', late: 'Late' };

/** How near a step is: overdue, within three weeks (a deadline) or ten days (a target), or not yet. */
export function urgency(v: MilestoneView): 'overdue' | 'soon' | 'later' {
  if (v.overdue) return 'overdue';
  if ((v.state === 'todo' || v.state === 'doing') && v.daysLeft <= (v.def.kind === 'deadline' ? 21 : 10)) return 'soon';
  return 'later';
}

/** A step's state as a round mark: a tick when done, half when started, an outline (red when overdue) when not. */
export function StateMark({ view, className }: { view: Pick<MilestoneView, 'state' | 'overdue' | 'daysLeft' | 'def'>; className?: string }) {
  const u = urgency(view as MilestoneView);
  const base = cn('flex size-[18px] shrink-0 items-center justify-center rounded-full', className);
  if (view.state === 'done') return <span className={cn(base, 'bg-ok text-white')}><Check className="size-3" strokeWidth={3} /></span>;
  if (view.state === 'na') return <span className={cn(base, 'bg-sunken text-ink-3')}><Minus className="size-3" strokeWidth={2.5} /></span>;
  const ring = u === 'overdue' ? 'text-danger' : u === 'soon' ? 'text-warn' : view.state === 'doing' ? 'text-info' : 'text-control';
  if (view.state === 'doing') {
    return (
      <span className={cn(base, ring)}>
        <svg viewBox="0 0 18 18" className="size-[18px]" aria-hidden>
          <circle cx="9" cy="9" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M9 3.5 A5.5 5.5 0 0 1 9 14.5 Z" fill="currentColor" />
        </svg>
      </span>
    );
  }
  return <span className={cn(base, ring)}>{u === 'later' ? <Circle className="size-[18px]" strokeWidth={1.6} /> : <CircleDashed className="size-[18px]" strokeWidth={2} />}</span>;
}

export function FormPill({ form, audited }: { form: CompanyForm; audited?: boolean }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-sunken px-1.5 text-micro font-medium text-ink-2" title={audited ? 'Revisjonspliktig' : undefined}>
      {formLabel(form)}{audited && <span className="text-accent-ink">Rev.</span>}
    </span>
  );
}

/** "in 12 days", "today", "3 days late". */
export function daysText(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 0) return `in ${days} days`;
  return days === -1 ? '1 day late' : `${-days} days late`;
}

/** The due date, with the reason when it isn't the date in the rules. */
export function DueLine({ view }: { view: MilestoneView }) {
  return (
    <span className="num text-small text-ink-3">
      {formatDayShort(view.due.date)}{view.due.date.slice(0, 4) !== view.due.original.slice(0, 4) ? ` ${view.due.date.slice(0, 4)}` : ''}
      {view.due.moved && <span title={`Moved from ${formatDate(view.due.original)}, a weekend or public holiday`}> · moved</span>}
      {view.due.overridden && <span title="Set by hand for this client"> · own date</span>}
    </span>
  );
}

/** "1 Feb" (or the workspace's own way of writing it). */
export function dayMonth(d: ISODate): string {
  const [y, m, day] = parts(d);
  return new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, day)));
}

/** A profile that shows the usual wording of a step, for places that speak of the step across clients. */
export const ANY_PROFILE = { form: 'AS', audited: false, employees: true, vat: true, inventory: false, projects: false, car: false } as const;

/** A card on the year-end screens: a heading with a line under it, actions on the right, then the body. `flush` leaves the edges to rows. */
export function Panel({ title, count, sub, actions, label, flush, className, bodyClass, children }: {
  title: string; count?: ReactNode; sub?: ReactNode; actions?: ReactNode; label?: string; flush?: boolean; className?: string; bodyClass?: string; children: ReactNode;
}) {
  return (
    <Card as="section" aria-label={label ?? title} className={cn('flex min-w-0 flex-col', className)}>
      <header className={cn('flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-b border-line px-[18px]', sub ? 'py-3' : 'py-2')}>
        <div className="min-w-0 max-sm:flex-1">
          <h2 className="flex items-baseline gap-2.5 text-title font-semibold">{title}{count !== undefined && count !== null && <span className="num text-small font-normal tracking-normal text-ink-3">{count}</span>}</h2>
          {sub && <div className="mt-0.5 max-w-[78ch] text-small text-pretty text-ink-3">{sub}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
      </header>
      <div className={cn('min-w-0 flex-1', !flush && 'px-[18px] py-4', bodyClass)}>{children}</div>
    </Card>
  );
}

/** The last row of a list that shows only its first few. */
export function MoreRow({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-10 w-full items-center px-[18px] text-small font-medium text-ink-3 transition-colors hover:bg-hover/60 hover:text-ink focus-visible:-outline-offset-2">{open ? 'Show fewer' : children}</button>;
}

/** A step's state as a small dot, for rows of steps that aren't buttons themselves. */
export function StepDot({ view }: { view: MilestoneView }) {
  const u = urgency(view);
  const tone = view.state === 'done' ? 'bg-ok border-ok' : view.state === 'na' ? 'bg-sunken border-sunken'
    : u === 'overdue' ? 'bg-danger border-danger' : view.state === 'doing' ? 'bg-info border-info' : u === 'soon' ? 'border-warn bg-warn-soft' : 'border-line-strong bg-surface';
  return <span title={`${view.def.short}: ${STATE_LABEL[view.state]}${view.overdue ? ', overdue' : ''}`} className={cn('inline-block size-2.5 shrink-0 rounded-full border-[1.5px]', tone)} />;
}

/** "12 %", rounded. */
export const pct = (x: number) => `${Math.round(x * 100)}%`;

const LEAF_TONE = { danger: 'bg-danger-soft text-danger', warn: 'bg-warn-soft text-warn', accent: 'bg-accent-soft text-accent-ink', ok: 'bg-ok-soft text-ok', neutral: 'bg-sunken text-ink-2' };

/** A date as a calendar leaf: the month on a band coloured by how near it is, the day under it. */
export function DateLeaf({ date, tone = 'accent', big }: { date: ISODate; tone?: keyof typeof LEAF_TONE; big?: boolean }) {
  const [y, m, d] = parts(date);
  const at = new Date(Date.UTC(y, m - 1, d));
  const month = new Intl.DateTimeFormat(getLocale(), { month: 'short', timeZone: 'UTC' }).format(at).replace('.', '');
  const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', timeZone: 'UTC' }).format(at).replace('.', '');
  return (
    <span aria-hidden className={cn('flex shrink-0 flex-col items-center overflow-hidden rounded-lg border border-line bg-surface text-center shadow-soft', big ? 'w-13' : 'w-11')}>
      <span className={cn('w-full py-[2px] text-micro font-medium', LEAF_TONE[tone])}>{month}</span>
      <span className={cn('num leading-none font-semibold tracking-[-0.02em]', big ? 'pt-1.5 text-[21px]' : 'pt-1 text-heading')}>{d}</span>
      <span className={cn('text-micro text-ink-3', big ? 'pt-0.5 pb-1.5' : 'pb-1')}>{weekday}</span>
    </span>
  );
}
