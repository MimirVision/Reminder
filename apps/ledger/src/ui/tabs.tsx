// The one tab bar: views of a page, with counts. The line under the chosen tab slides to the next one. Arrow keys move
// between tabs, and when they don't all fit the bar scrolls and fades at the edge that has more.
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';
import { arrowKeys, useMarker } from './marker';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  count?: number;
  /** The count is something to act on: overdue work, documents that are late. */
  alert?: boolean;
  /** A thin line before this tab, between groups. */
  divide?: boolean;
}

export function Tabs<T extends string>({ label, items, value, onChange, trailing, className }: {
  label: string; items: TabItem<T>[]; value: T | undefined; onChange: (id: T) => void;
  /** Sits after the last tab and scrolls with it, e.g. "Save view". Outside the tab list itself, which holds only tabs. */
  trailing?: ReactNode; className?: string;
}) {
  const [row, at] = useMarker('[role=tab][aria-selected=true]', value);
  const [edge, setEdge] = useState({ start: false, end: false });
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const check = () => setEdge((was) => {
      const now = { start: el.scrollLeft > 4, end: el.scrollWidth - el.scrollLeft - el.clientWidth > 4 };
      return was.start === now.start && was.end === now.end ? was : now;
    });
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); };
  }, [row, items.length]);
  // The chosen tab is always in view, also when it was chosen from somewhere else.
  useEffect(() => {
    const el = row.current, on = el?.querySelector<HTMLElement>('[role=tab][aria-selected=true]');
    if (!el || !on) return;
    if (on.offsetLeft < el.scrollLeft + 24 || on.offsetLeft + on.offsetWidth > el.scrollLeft + el.clientWidth - 24) el.scrollTo({ left: on.offsetLeft - 48 });
  }, [value, row]);
  return (
    <div className={cn('border-b border-line', className)}>
      <div ref={row}
        className={cn('relative -mb-px flex items-center gap-5 overflow-x-auto [scrollbar-width:none]',
          edge.start && edge.end ? '[mask-image:linear-gradient(to_right,transparent,black_32px,black_calc(100%-32px),transparent)]'
            : edge.end ? '[mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)]' : edge.start && '[mask-image:linear-gradient(to_right,transparent,black_32px)]')}>
        <div role="tablist" aria-label={label} onKeyDown={arrowKeys('[role=tab]')} className="flex shrink-0 gap-6">
          {items.map((t) => {
            const on = t.id === value;
            const Icon = t.icon;
            return (
              <Fragment key={t.id}>
                {t.divide && <span aria-hidden className="h-4 w-px self-center bg-line-strong" />}
                <button type="button" role="tab" aria-selected={on} tabIndex={on || !value ? 0 : -1} onClick={() => onChange(t.id)}
                  className={cn('flex h-10 shrink-0 items-center gap-1.5 rounded-md text-body font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2', on ? 'text-ink' : 'text-ink-3 hover:text-ink')}>
                  {Icon && <Icon className={cn('size-4', on ? 'text-accent' : 'text-ink-3')} strokeWidth={1.9} />}
                  {t.label}
                  {t.count !== undefined && (
                    <span className={cn('num text-small', t.alert && t.count > 0 ? 'font-medium text-danger' : 'font-normal text-ink-3')}>{t.count}</span>
                  )}
                </button>
              </Fragment>
            );
          })}
        </div>
        {trailing}
        {at && <span aria-hidden className="absolute bottom-0 h-0.5 rounded-full bg-accent transition-[left,width] duration-200 ease-out-soft" style={at} />}
      </div>
    </div>
  );
}
