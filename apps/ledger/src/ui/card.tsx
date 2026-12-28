import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

/** The surface everything on a page sits on. */
export const Card = forwardRef<HTMLElement, HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' }>(function Card({ as: As = 'div', className, ...rest }, ref) {
  return <As ref={ref as never} className={cn('relative overflow-clip rounded-xl border border-line bg-surface shadow-card', className)} {...rest} />;
});

/** A card's heading: what it is, how many, and what can be done with all of it. The same height and type on every page. */
export function CardHead({ title, count, hint, actions, tone, level = 2, rule = true, className }: {
  title: ReactNode; count?: ReactNode; hint?: ReactNode; actions?: ReactNode; tone?: 'danger'; level?: 2 | 3;
  /** The line under the heading; leave it out when the content follows directly (a chart, a form). */
  rule?: boolean; className?: string;
}) {
  const H = level === 3 ? 'h3' : 'h2';
  return (
    <header className={cn('flex min-h-12 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 px-[18px] py-2', rule && 'border-b border-line', className)}>
      <H className={cn('min-w-0 truncate text-title font-semibold', tone === 'danger' ? 'text-danger' : 'text-ink')}>{title}</H>
      {count !== undefined && count !== null && <span className="num shrink-0 text-small text-ink-3">{count}</span>}
      {hint && <p className="min-w-0 truncate text-small text-ink-3">{hint}</p>}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-3">{actions}</div>}
    </header>
  );
}
