// A quiet line above a page's content: something worth doing, said once, with its own button and a way to put it off.
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';

const TONE = { accent: 'text-accent', ok: 'text-ok', warn: 'text-warn', danger: 'text-danger' } as const;

export function Notice({ icon: Icon, title, children, actions, label, tone = 'accent', className }: {
  icon: LucideIcon; title: ReactNode; children?: ReactNode; actions?: ReactNode;
  /** Makes it a landmark of its own, for something that is offered rather than told. */
  label?: string; tone?: keyof typeof TONE; className?: string;
}) {
  return (
    <div role={label ? 'region' : undefined} aria-label={label}
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface py-2 pr-2.5 pl-4 shadow-card', className)}>
      <Icon className={cn('size-[18px] shrink-0 self-start sm:self-center max-sm:mt-2', TONE[tone])} aria-hidden />
      <p className="min-w-[min(calc(100%-32px),240px)] flex-1 py-1.5 text-body text-pretty text-ink-2">
        <span className="mr-2 font-medium text-ink max-sm:mr-0 max-sm:block">{title}</span>{children}
      </p>
      {actions && <div className="ml-auto flex items-center gap-1.5">{actions}</div>}
    </div>
  );
}
