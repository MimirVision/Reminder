// Moving through time: one step back, to now, one step forward, as one control. It keeps its place and its width
// whatever period is shown, so stepping through several is one spot to click.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from './cn';
import { Tip } from './tooltip';

export function PeriodNav({ unit, onMove, onNow, now = 'Today', atNow, atEnd, className }: {
  /** "month": what one step is. */
  unit: string; onMove: (n: 1 | -1) => void; onNow: () => void; now?: string;
  /** Now is what is showing, and going there would do nothing. */
  atNow?: boolean;
  /** There is nothing after this one. */
  atEnd?: boolean; className?: string;
}) {
  const part = 'flex h-full items-center justify-center text-ink-2 transition-colors hover:bg-hover hover:text-ink focus-visible:relative focus-visible:z-10 disabled:pointer-events-none disabled:text-ink-3 disabled:opacity-50';
  return (
    <div role="group" aria-label={`Change ${unit}`} className={cn('flex h-8 shrink-0 divide-x divide-line rounded-md border border-line-strong bg-surface shadow-soft', className)}>
      <Tip label={`Previous ${unit}`}><button type="button" aria-label={`Previous ${unit}`} onClick={() => onMove(-1)} className={cn(part, 'w-8 rounded-l-[7px]')}><ChevronLeft className="size-4" /></button></Tip>
      <button type="button" disabled={atNow} onClick={onNow} className={cn(part, 'px-3 text-body font-medium')}>{now}</button>
      <Tip label={`Next ${unit}`}><button type="button" aria-label={`Next ${unit}`} disabled={atEnd} onClick={() => onMove(1)} className={cn(part, 'w-8 rounded-r-[7px]')}><ChevronRight className="size-4" /></button></Tip>
    </div>
  );
}
