import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown, Search, X, type LucideIcon } from 'lucide-react';
import { Kbd } from './button';
import { cn } from './cn';
import { arrowKeys, useMarker } from './marker';

const control = 'w-full rounded-md border border-line-strong bg-surface px-2.5 text-body text-ink shadow-soft placeholder:text-ink-3 transition-[border-color,box-shadow] duration-100 hover:border-control focus:border-accent focus:ring-3 focus:ring-accent/15 disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus:ring-danger/15';

/** A value that reads as plain text until it is touched: for a panel, where most fields are looked at, not filled in. */
const quietControl = 'rounded-md border border-transparent bg-transparent px-2.5 text-body text-ink placeholder:text-ink-3 transition-[background-color,border-color,box-shadow] duration-100 hover:bg-hover focus:border-accent focus:bg-surface focus:ring-3 focus:ring-accent/15 disabled:opacity-50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { quiet?: boolean }>(function Input({ className, quiet, ...rest }, ref) {
  return <input ref={ref} className={cn(quiet ? quietControl : control, 'h-8', className)} {...rest} />;
});

/** A field you choose from instead of typing in (a date, when to be notified): it looks like the others and opens something. */
export const FieldButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon; quiet?: boolean; /** Nothing chosen: the text says what to do. */ empty?: boolean }>(
  function FieldButton({ icon: Icon, quiet, empty, className, children, type = 'button', ...rest }, ref) {
    return (
      <button ref={ref} type={type} {...rest}
        className={cn('flex h-8 max-w-full min-w-0 items-center gap-2 rounded-md border px-2.5 text-left text-body transition-[background-color,border-color,box-shadow] duration-100 disabled:opacity-50 data-[state=open]:border-accent data-[state=open]:ring-3 data-[state=open]:ring-accent/15',
          quiet ? 'border-transparent hover:bg-hover' : 'w-full border-line-strong bg-surface shadow-soft hover:border-control', className)}>
        {Icon && <Icon className="size-4 shrink-0 text-ink-3" />}
        <span className={cn('num min-w-0 truncate', empty ? 'text-ink-3' : 'text-ink')}>{children}</span>
      </button>
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(control, 'min-h-20 resize-y py-2 leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { quiet?: boolean; /** What the choice looks like in the lists (a priority's bars), inside the field. */ mark?: ReactNode }>(function Select({ className, children, quiet, mark, ...rest }, ref) {
  return (
    <div className={cn('group/select relative', quiet && 'w-fit max-w-full', className)}>
      {mark && <span className="pointer-events-none absolute top-1/2 left-2.5 z-[1] flex -translate-y-1/2">{mark}</span>}
      <select ref={ref} className={cn(quiet ? cn(quietControl, 'max-w-full truncate [field-sizing:content]') : control, 'h-8 appearance-none', quiet ? 'pr-7' : 'pr-8', mark ? '!pl-[34px]' : null)} {...rest}>{children}</select>
      <ChevronDown className={cn('pointer-events-none absolute top-1/2 size-3.5 -translate-y-1/2 text-ink-3 transition-opacity',
        quiet ? 'right-2 opacity-0 group-focus-within/select:opacity-100 group-hover/select:opacity-100 pointer-coarse:opacity-60' : 'right-2.5')} />
    </div>
  );
});

/** The one search box: an icon, a way to clear it, and the key that jumps to it. */
export const SearchInput = forwardRef<HTMLInputElement, {
  value: string; onChange: (v: string) => void; label: string; placeholder?: string; shortcut?: string; className?: string; autoFocus?: boolean;
}>(function SearchInput({ value, onChange, label, placeholder, shortcut, className, autoFocus }, ref) {
  return (
    <div className={cn('group relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" />
      <input ref={ref} autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? label} aria-label={label}
        onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.stopPropagation(); onChange(''); } }}
        className={cn(control, 'h-8 pr-8 pl-8')} />
      {value ? (
        <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded text-ink-3 hover:bg-hover hover:text-ink"><X className="size-3.5" /></button>
      ) : shortcut && <span aria-hidden className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 group-focus-within:hidden md:block"><Kbd>{shortcut}</Kbd></span>}
    </div>
  );
});

/** A labelled form row with optional hint and error. The control gets the id via render prop. */
export function Field({ label, hint, error, children, className, action }: {
  label: string; hint?: ReactNode; error?: string | null; className?: string;
  /** Another way to fill it in ("Several clients…"), at the end of the label's line. */
  action?: ReactNode;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {action ? (
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="text-small font-medium text-ink-2">{label}</label>
          <span className="text-small">{action}</span>
        </div>
      ) : <label htmlFor={id} className="text-small font-medium text-ink-2">{label}</label>}
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? <p id={`${id}-err`} className="text-small text-danger">{error}</p>
        : hint ? <p id={`${id}-hint`} className="text-small text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Switch({ checked, onChange, disabled, ...rest }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; id?: string; 'aria-label'?: string; 'aria-describedby'?: string }) {
  return <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} {...rest} />;
}

/**
 * One setting in a card of them: what it is and what it does on the left, its control on the right. On a phone the
 * control goes underneath, unless it is small (`inline`: a switch, a button). `below` takes the whole width.
 */
export function SettingRow({ label, hint, children, below, inline, off, className }: {
  label: ReactNode; hint?: ReactNode; inline?: boolean; className?: string; below?: ReactNode;
  /** Shown, but nothing it says applies right now. */
  off?: boolean;
  children?: ReactNode | ((props: { id: string; 'aria-describedby'?: string }) => ReactNode);
}) {
  const id = useId();
  const control = typeof children === 'function' ? children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined }) : children;
  const name = 'text-body font-medium text-ink';
  return (
    <div className={cn('px-[18px] py-3.5 transition-opacity', off && 'opacity-50', className)}>
      <div className={cn('flex justify-between gap-x-8 gap-y-2.5', inline ? 'items-center' : 'max-sm:flex-col sm:items-center')}>
        <div className="min-w-0 flex-1">
          {typeof children === 'function' ? <label htmlFor={id} className={name}>{label}</label> : <p className={name}>{label}</p>}
          {hint && <div id={`${id}-hint`} className="mt-0.5 max-w-[62ch] text-small text-pretty text-ink-3">{hint}</div>}
        </div>
        {control && <div className="shrink-0">{control}</div>}
      </div>
      {below && <div className="mt-3">{below}</div>}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, description, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean;
}) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', disabled && 'cursor-default opacity-50')}>
      <input type="checkbox" className="mt-[1.5px]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="flex flex-col">
        <span className="text-body text-ink">{label}</span>
        {description && <span className="text-small text-ink-3">{description}</span>}
      </span>
    </label>
  );
}

/** Narrowing a list in place: one of a few, each with how many it would leave. An empty one keeps its place, quietly. */
export function Chips<T extends string>({ value, onChange, options, label, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string; className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={arrowKeys('[role=radio]')} className={cn('flex min-w-0 gap-1 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] sm:flex-wrap', className)}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(o.value)}
            className={cn('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-small font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2',
              on ? 'bg-accent-soft text-accent-ink' : cn('hover:bg-ink/[0.05] hover:text-ink', o.count === 0 ? 'text-ink-3' : 'text-ink-2'))}>
            {o.label}{o.count !== undefined && <> <span className={cn('num font-normal', !on && 'text-ink-3')}>{o.count}</span></>}
          </button>
        );
      })}
    </div>
  );
}

/** A compact segmented control (Month | Week, List | Board …). The chosen part slides to where it is picked. */
export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  const [row, at] = useMarker('[role=radio][aria-checked=true]', value);
  return (
    <div ref={row} role="radiogroup" aria-label={label} onKeyDown={arrowKeys('[role=radio]')} className="relative inline-flex h-8 items-center rounded-md bg-ink/[0.055] p-0.5">
      {at && <span aria-hidden className="absolute inset-y-0.5 rounded-[5px] bg-raised shadow-soft transition-[left,width] duration-200 ease-out-soft" style={at} />}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={cn('relative h-7 rounded-[5px] px-3 text-small font-medium max-lg:px-2.5 whitespace-nowrap transition-colors', value === o.value ? 'text-ink' : 'text-ink-2 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
