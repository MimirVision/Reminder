// Numbers side by side, each with what it is and the one thing that puts it in proportion. One card, thin lines between.
import type { ReactNode } from 'react';
import { Link } from '../router';
import { cn } from './cn';

export const statGrid = 'grid grid-cols-2 gap-px bg-line sm:grid-cols-4';

const TONE = { danger: 'text-danger', ok: 'text-ok', warn: 'text-warn' } as const;

export function StatTile({ label, value, of, detail, tone, to, action, className }: {
  label: string; value: number; detail?: ReactNode;
  /** The whole the number is a part of: "12 / 40". */
  of?: number;
  /** One thing to do about it, at the end of the tile. */
  action?: ReactNode;
  /** Colours the number when there is one; a zero stays plain. */
  tone?: keyof typeof TONE; to?: string; className?: string;
}) {
  const cls = cn('flex min-h-[92px] min-w-0 flex-col bg-surface px-[18px] py-3', to && 'transition-colors hover:bg-raised', className);
  const body = (
    <>
      <span className="truncate text-small font-medium text-ink-2">{label}</span>
      <span className={cn('num mt-1 text-display leading-none font-semibold tracking-[-0.02em]', value > 0 && tone ? TONE[tone] : 'text-ink')}>
        {value}{of !== undefined && <span className="ml-1.5 text-title font-normal tracking-normal text-ink-3">of {of}</span>}
      </span>
      {detail && <span className="num mt-1.5 truncate text-caption text-ink-3">{detail}</span>}
    </>
  );
  if (action) {
    return (
      <div role="listitem" className={cn(cls, '!flex-row flex-wrap items-start justify-between gap-x-3 gap-y-2.5')}>
        <div className="flex min-w-0 flex-col">{body}</div>{action}
      </div>
    );
  }
  return to ? <Link to={to} className={cls}>{body}</Link> : <div role="listitem" className={cls}>{body}</div>;
}
