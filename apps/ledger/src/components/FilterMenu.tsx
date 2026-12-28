import { useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { PHONE, useMedia } from '../lib/media';
import { cn } from '../ui/cn';
import { Popover } from '../ui/overlay';

/** The look of a filter: plain, or marked when it narrows the list. `quiet` leaves it plain, for a filter that is part of the open view. */
export const filterChip = (active: boolean, quiet?: boolean) => cn(
  'inline-flex h-8 max-w-52 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-small whitespace-nowrap transition-colors',
  active && !quiet ? 'border-accent/35 bg-accent-soft font-medium text-accent-ink hover:border-accent/60'
    : cn('border-line-strong bg-surface shadow-soft hover:border-control hover:bg-hover data-[state=open]:border-control data-[state=open]:bg-hover', active ? 'text-ink' : 'text-ink-2'),
);

/** A filter chip that opens a searchable multi-select. */
export function FilterMenu<T extends string>({ label, options, selected, onChange, searchable, summary: named, quiet }: {
  label: string; options: { value: T; label: string; hint?: ReactNode; icon?: ReactNode }[]; selected: T[]; onChange: (v: T[]) => void; searchable?: boolean;
  /** A name for the current selection when it has one (e.g. "Open" for to do + in progress + waiting). */
  summary?: string; quiet?: boolean;
}) {
  const [q, setQ] = useState('');
  // Not on a phone: the keyboard would cover the list before it is seen.
  const phone = useMedia(PHONE);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => o.label.toLowerCase().includes(s)) : options;
  }, [options, q]);
  const active = selected.length > 0;
  const summary = !active ? label : named ?? (selected.length === 1 ? options.find((o) => o.value === selected[0])?.label ?? label
    : selected.length === 2 ? selected.map((v) => options.find((o) => o.value === v)?.label).join(', ') : `${label}: ${selected.length}`);
  const toggle = (v: T) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <Popover label={`Filter by ${label.toLowerCase()}`} onOpenChange={() => setQ('')} trigger={
      <button className={filterChip(active, quiet)}>
        <span className="truncate">{summary}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" />
      </button>
    }>
      <div className="w-64">
        {searchable && (
          <div className="relative border-b border-line">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
            <input autoFocus={!phone} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find ${label.toLowerCase()}…`} aria-label={`Find ${label.toLowerCase()}`}
              className="h-10 w-full bg-transparent pr-3 pl-9 text-body placeholder:text-ink-3 focus:outline-none max-md:h-11 max-md:pl-10" />
          </div>
        )}
        <div role="listbox" aria-multiselectable aria-label={label} className={cn('max-h-72 overflow-y-auto p-1 max-md:max-h-[58dvh] max-md:p-2', searchable && 'max-md:h-[58dvh]')}>
          {shown.map((o) => {
            const on = selected.includes(o.value);
            return (
              <button key={o.value} role="option" aria-selected={on} onClick={() => toggle(o.value)}
                className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-body hover:bg-hover focus-visible:bg-hover focus-visible:-outline-offset-2 max-md:h-11">
                <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors', on ? 'border-accent bg-accent text-on-accent' : 'border-control bg-surface')}>
                  {on && <Check className="size-3" strokeWidth={3} />}
                </span>
                {o.icon}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint && <span className="shrink-0 text-caption text-ink-3">{o.hint}</span>}
              </button>
            );
          })}
          {!shown.length && <p className="px-2 py-3 text-small text-ink-3">No matches.</p>}
        </div>
        {active && (
          <div className="border-t border-line p-1"><button onClick={() => onChange([])} className="h-8 w-full rounded-md text-small font-medium text-ink-2 hover:bg-hover hover:text-ink max-md:h-11">Clear</button></div>
        )}
      </div>
    </Popover>
  );
}
