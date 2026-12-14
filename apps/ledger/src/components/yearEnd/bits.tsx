// Small pieces the årsoppgjør screens share: how a step's state looks, the risk, the progress ring.
import type { ReactNode } from 'react';
import { Check, Circle, CircleDashed, Minus } from 'lucide-react';
import { formatDate, formatDayShort, getLocale } from '../../lib/format';
import { parts, type ISODate } from '../../lib/dates';
import { formLabel, type CompanyForm, type MilestoneState, type MilestoneView, type RiskLevel } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';

export const STATE_LABEL: Record<MilestoneState, string> = { todo: 'To do', doing: 'In progress', done: 'Done', na: 'Not applicable' };
export const RISK_LABEL: Record<RiskLevel, string> = { ok: 'On track', watch: 'Keep an eye on', late: 'Late' };
export const RISK_TONE: Record<RiskLevel, string> = { ok: 'bg-ok', watch: 'bg-warn', late: 'bg-danger' };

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
  const ring = u === 'overdue' ? 'text-danger' : u === 'soon' ? 'text-warn' : view.state === 'doing' ? 'text-info' : 'text-line-strong';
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

export function RiskDot({ level, className }: { level: RiskLevel; className?: string }) {
  return <span role="img" aria-label={RISK_LABEL[level]} title={RISK_LABEL[level]} className={cn('inline-block size-2 shrink-0 rounded-full', RISK_TONE[level], className)} />;
}

export function FormPill({ form, audited }: { form: CompanyForm; audited?: boolean }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[4px] bg-sunken px-1.5 text-[10.5px] font-semibold tracking-wide text-ink-2" title={audited ? 'Revisjonspliktig' : undefined}>
      {formLabel(form)}{audited && <span className="text-[9px] text-accent-ink">REV</span>}
    </span>
  );
}

/** A ring that fills as the season is done. */
export function ProgressRing({ ratio, size = 112, stroke = 10, children }: { ratio: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-sunken)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-ok)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * Math.min(1, Math.max(0, ratio))} ${c}`} className="transition-[stroke-dasharray] duration-700 ease-out" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** A thin bar for done out of total. */
export function Bar({ done, total, tone = 'ok', className }: { done: number; total: number; tone?: 'ok' | 'accent' | 'warn'; className?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <span className={cn('block h-1.5 overflow-hidden rounded-full bg-sunken', className)} role="img" aria-label={`${done} of ${total}`}>
      <span className={cn('block h-full rounded-full transition-[width] duration-500', tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : 'bg-accent')} style={{ width: `${pct}%` }} />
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
    <span className="num text-[12px] text-ink-3">
      {formatDayShort(view.due.date)}{view.due.date.slice(0, 4) !== view.due.original.slice(0, 4) ? ` ${view.due.date.slice(0, 4)}` : ''}
      {view.due.moved && <span title={`Moved from ${formatDate(view.due.original)}, a weekend or public holiday`}> · moved</span>}
      {view.due.overridden && <span title="Set by hand for this client"> · own date</span>}
    </span>
  );
}

export const shortDate = (d: ISODate) => formatDayShort(d);
/** "1 Feb" (or the workspace's own way of writing it). */
export function dayMonth(d: ISODate): string {
  const [y, m, day] = parts(d);
  return new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, day)));
}

/** A profile that shows the usual wording of a step, for places that speak of the step across clients. */
export const ANY_PROFILE = { form: 'AS', audited: false, employees: true, vat: true, inventory: false, projects: false, car: false } as const;

/** A card on the year-end screens: a title with an optional icon and line under it, actions on the right, then the body. */
export function Panel({ title, sub, icon: Icon, actions, label, className, bodyClass, children }: {
  title: ReactNode; sub?: ReactNode; icon?: typeof Check; actions?: ReactNode; label?: string; className?: string; bodyClass?: string; children: ReactNode;
}) {
  return (
    <section aria-label={label ?? (typeof title === 'string' ? title : undefined)} className={cn('flex min-w-0 flex-col rounded-2xl border border-line bg-surface', className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-ink"><Icon className="size-4" /></span>}
          <div className="min-w-0">
            <h3 className="text-[14px] leading-tight font-semibold">{title}</h3>
            {sub && <p className="mt-1 text-[12px] leading-snug text-ink-3">{sub}</p>}
          </div>
        </div>
        {actions}
      </header>
      <div className={cn('min-w-0 flex-1 px-5 pb-5', bodyClass)}>{children}</div>
    </section>
  );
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

const LEAF_TONE = { danger: 'bg-danger-soft text-danger', warn: 'bg-warn-soft text-warn', accent: 'bg-accent-soft text-accent-ink', ok: 'bg-ok-soft text-ok', neutral: 'bg-sunken text-ink-3' };

/** A date as a calendar leaf: the month on a band coloured by how near it is, the day under it. */
export function DateLeaf({ date, tone = 'accent', big }: { date: ISODate; tone?: keyof typeof LEAF_TONE; big?: boolean }) {
  const [y, m, d] = parts(date);
  const at = new Date(Date.UTC(y, m - 1, d));
  const month = new Intl.DateTimeFormat(getLocale(), { month: 'short', timeZone: 'UTC' }).format(at).replace('.', '');
  const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', timeZone: 'UTC' }).format(at).replace('.', '');
  return (
    <span aria-hidden className={cn('flex shrink-0 flex-col items-center overflow-hidden rounded-[10px] border border-line bg-surface text-center shadow-soft', big ? 'w-14' : 'w-11')}>
      <span className={cn('w-full py-[2px] text-[9.5px] font-semibold tracking-wide uppercase', LEAF_TONE[tone])}>{month}</span>
      <span className={cn('num leading-none font-semibold tracking-[-0.02em]', big ? 'pt-1.5 text-[22px]' : 'pt-1 text-[16px]')}>{d}</span>
      <span className={cn('pb-1 text-ink-3', big ? 'text-[10.5px]' : 'text-[9.5px]')}>{weekday}</span>
    </span>
  );
}
