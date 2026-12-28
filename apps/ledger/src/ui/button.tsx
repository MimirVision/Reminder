import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from './cn';
import { Tip } from './tooltip';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover shadow-fill',
  secondary: 'bg-surface text-ink border border-line-strong hover:border-control hover:bg-hover active:bg-sunken shadow-soft',
  ghost: 'text-ink-2 hover:bg-ink/[0.06] hover:text-ink active:bg-ink/10 data-[state=open]:bg-ink/[0.06]',
  subtle: 'bg-sunken text-ink-2 hover:bg-hover hover:text-ink',
  danger: 'bg-danger-strong text-white hover:brightness-110 shadow-fill',
};
const SIZE: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-small gap-1.5 rounded-md',
  md: 'h-8 px-3 text-body gap-2 rounded-md',
};

const BASE = 'inline-flex shrink-0 select-none items-center justify-center font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,filter,scale] duration-100 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0';
/** The look of a button, for a link that acts like one. */
export const buttonCls = (variant: Variant = 'secondary', size: Size = 'md') => cn(BASE, VARIANT[variant], SIZE[size]);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  /** The shortcut that does the same, shown in the tooltip. */
  keys?: string;
}

/** `title` shows as a tooltip in the app's own style. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, className, children, disabled, title, keys, type = 'button', ...rest }, ref,
) {
  const button = (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(buttonCls(variant, size), className)}
      {...rest}
    >
      {loading && <Loader2 className="animate-spin" />}
      {children}
    </button>
  );
  return title ? <Tip label={title} keys={keys}>{button}</Tip> : button;
});

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: 'sm' | 'md'; keys?: string }>(
  function IconButton({ label, className, size = 'md', type = 'button', title, keys, ...rest }, ref) {
    return (
      <Tip label={title ?? label} keys={keys}>
        <button
          ref={ref}
          type={type}
          aria-label={label}
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink active:bg-ink/10 data-[state=open]:bg-ink/[0.06] data-[state=open]:text-ink disabled:opacity-40',
            size === 'sm' ? 'size-6 [&_svg]:size-3.5' : 'size-8 [&_svg]:size-4',
            className,
          )}
          {...rest}
        />
      </Tip>
    );
  },
);

/** A key to press. Not shown on a touch screen, where there is none. */
export function Kbd({ children, className }: { children: string; className?: string }) {
  return <kbd className={cn('inline-flex pointer-coarse:hidden h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-line bg-sunken px-1 font-sans text-micro font-medium text-ink-3', className)}>{children}</kbd>;
}
