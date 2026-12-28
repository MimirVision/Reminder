import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';

/** An icon on a small stack of pages: the picture for "nothing here". */
function PageStack({ icon: Icon, tone, small }: { icon: LucideIcon; tone?: 'ok'; small?: boolean }) {
  const page = cn('absolute inset-0 rounded-lg border border-line bg-surface', small ? 'rounded-lg' : 'rounded-xl');
  return (
    <span className={cn('relative', small ? 'size-9' : 'size-12')} aria-hidden>
      <span className={cn(page, 'origin-bottom translate-x-[14%] rotate-[9deg] opacity-60')} />
      <span className={cn(page, 'origin-bottom -translate-x-[14%] -rotate-[9deg] opacity-80')} />
      <span className={cn(page, 'flex items-center justify-center shadow-soft', tone === 'ok' ? 'text-ok' : 'text-ink-3')}><Icon className={small ? 'size-4' : 'size-5'} strokeWidth={1.8} /></span>
    </span>
  );
}

export function EmptyState({ icon, title, body, action, compact, tone, as: Title = 'p' }: {
  icon: LucideIcon; title: string; body?: ReactNode; action?: ReactNode; compact?: boolean; tone?: 'ok';
  /** The page's own heading, when this is all there is on it. */
  as?: 'p' | 'h1';
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 text-center', compact ? 'py-8' : 'py-16')}>
      <PageStack icon={icon} tone={tone} small={compact} />
      <Title className={cn('font-semibold text-ink', compact ? 'mt-3.5 text-body' : 'mt-5 text-title')}>{title}</Title>
      {body && <p className="mt-1 max-w-sm text-small text-pretty text-ink-3">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A calm "nothing here" for a card, in the middle of the room it has. `good` is for work that is done, not just absent. */
export function QuietLine({ icon, good, children }: { icon: LucideIcon; good?: boolean; children: ReactNode }) {
  return (
    <div className="flex h-full min-h-28 flex-col items-center justify-center gap-3 px-6 py-5 text-center text-small text-pretty text-ink-3">
      <PageStack icon={icon} tone={good ? 'ok' : undefined} small />
      <p className="max-w-64">{children}</p>
    </div>
  );
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-(--row-h) items-center gap-4 px-[18px]">
          <div className="skeleton size-[18px] shrink-0 rounded-full" />
          <div className="skeleton h-3" style={{ width: `${26 + ((i * 37) % 30)}%` }} />
          <div className="skeleton ml-auto h-3 w-24" />
          <div className="skeleton hidden h-3 w-16 sm:block" />
        </div>
      ))}
    </div>
  );
}

/** While the workspace loads: the same frame the page will have (bar, title, content), so nothing jumps when it arrives. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="h-[52px] border-b border-line"><div className="mx-auto flex h-full w-full max-w-[1400px] items-center justify-end gap-3 px-4 md:px-8"><div className="skeleton h-8 w-60 max-md:hidden" /><div className="skeleton h-8 w-28" /></div></div>
      <div className="mx-auto w-full max-w-[1400px] px-4 pt-7 md:px-8">
        <div className="skeleton h-7 w-52 rounded-md" />
        <div className="skeleton mt-3 mb-8 h-3.5 w-72 max-w-full" />
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex h-12 items-center border-b border-line px-[18px]"><div className="skeleton h-3.5 w-28" /></div>
          <SkeletonRows rows={9} />
        </div>
      </div>
    </div>
  );
}
