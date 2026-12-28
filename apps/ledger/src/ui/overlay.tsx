import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Dialog as D, DropdownMenu as M, Popover as P } from 'radix-ui';
import { Check, X } from 'lucide-react';
import { Button, IconButton, Kbd } from './button';
import { cn } from './cn';
import { PHONE, useMedia } from '../lib/media';
import { openedFrom, useEscapeWithTip, useReturnFocus } from './focus';
import { useScrollBody } from './scroll';

/**
 * Escape inside a field that handles it itself (marked data-escape-local, e.g. a checklist item being edited) cancels
 * that edit instead of closing the dialog or panel around it.
 */
function keepEscapeLocal(e: KeyboardEvent) {
  if ((document.activeElement as HTMLElement | null)?.closest('[data-escape-local]')) e.preventDefault();
}

/**
 * A click on a toast (its Undo) leaves the dialog or panel behind it open. The outside click is handled after the
 * click itself, by when the toast may already be gone: a target no longer in the page counts as one too.
 */
function keepOpenForToasts(e: { target: EventTarget | null; preventDefault(): void }) {
  if (e.target instanceof Element && (!e.target.isConnected || e.target.closest('[data-toasts]'))) e.preventDefault();
}

/** A centred modal dialog; on a phone it uses nearly the whole screen. */
export function Dialog({ open, onOpenChange, title, description, children, footer, aside, width = 'max-w-lg' }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode;
  /** A quiet line at the left of the footer (a hint about keys), dropped when there is no room for it. */
  aside?: ReactNode; width?: string;
}) {
  const giveBack = useReturnFocus(open);
  const box = useRef<HTMLDivElement>(null);
  useEscapeWithTip(open, box, () => onOpenChange(false));
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-scrim data-[state=closed]:animate-fade-out" />
        <D.Content ref={box}
          className={cn('fixed top-3 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] -translate-x-1/2 animate-pop-in flex-col rounded-2xl bg-surface shadow-dialog focus:outline-none data-[state=closed]:animate-pop-out sm:top-[10vh] sm:max-h-[80vh]', width)}
          onEscapeKeyDown={keepEscapeLocal} onInteractOutside={keepOpenForToasts} onCloseAutoFocus={giveBack}
          onOpenAutoFocus={(e) => {
            // Focus the first field; with nothing to fill in, the dialog itself, never the close button.
            const box = e.currentTarget as HTMLElement;
            e.preventDefault();
            (box.querySelector<HTMLElement>('input:not([type=checkbox]),textarea,select') ?? box).focus();
          }}
        >
          <div className="flex items-start gap-3 px-5 pt-[18px] pb-3">
            <div className="min-w-0 flex-1">
              <D.Title className="text-title font-semibold">{title}</D.Title>
              {description ? <D.Description className="mt-0.5 text-small text-ink-3">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close asChild><IconButton label="Close" className="-mt-1.5 -mr-2"><X /></IconButton></D.Close>
          </div>
          <DialogBody>{children}</DialogBody>
          {/* Wraps on a phone, so a footer with many actions never runs off the edge. */}
          {footer && (
            <div className="@container rounded-b-2xl border-t border-line bg-canvas/50 px-5 py-3">
              <div className="flex flex-wrap items-center justify-end gap-2">
                {aside && <div className="mr-auto hidden min-w-0 text-caption text-ink-3 @lg:block">{aside}</div>}
                {footer}
              </div>
            </div>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function DialogBody({ children }: { children: ReactNode }) {
  const { ref, alone } = useScrollBody();
  return <div ref={ref} tabIndex={alone ? 0 : undefined} className="min-h-0 overflow-y-auto px-5 pt-0.5 pb-5 focus-visible:-outline-offset-2">{children}</div>;
}

/** The same footer, for a dialog whose content knows what the buttons do: it stays at the bottom edge while the rest scrolls. */
export function DialogFoot({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 rounded-b-2xl border-t border-line bg-[color-mix(in_srgb,var(--c-canvas)_50%,var(--c-surface))] px-5 py-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {aside && <div className="mr-auto min-w-0 text-small text-ink-2">{aside}</div>}
        {children}
      </div>
    </div>
  );
}

/** A side panel that slides in from the right, leaving the list underneath (and its scroll position) intact. */
export function Sheet({ open, onOpenChange, title, children, width = 'w-[min(560px,100vw)]', back }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; width?: string;
  /** Where the keyboard goes when it closes, if there is a better place than what opened it. */
  back?: () => HTMLElement | null | undefined;
}) {
  const giveBack = useReturnFocus(open, back);
  const change = (o: boolean) => {
    // Its fields are saved when they are left, so closing it leaves the one being typed in first.
    const field = document.activeElement as HTMLElement | null;
    if (!o && field?.matches('input,textarea,select')) field.blur();
    onOpenChange(o);
  };
  const box = useRef<HTMLDivElement>(null);
  useEscapeWithTip(open, box, () => change(false));
  return (
    <D.Root open={open} onOpenChange={change}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 animate-fade-in bg-scrim/45 data-[state=closed]:animate-fade-out" />
        <D.Content ref={box}
          className={cn('fixed inset-y-0 right-0 z-40 flex animate-slide-in flex-col overflow-hidden bg-surface shadow-panel focus:outline-none data-[state=closed]:animate-slide-out sm:inset-y-2 sm:right-2 sm:rounded-2xl', width)}
          onEscapeKeyDown={keepEscapeLocal} onInteractOutside={keepOpenForToasts} onCloseAutoFocus={giveBack}
          // The panel itself, not its first field: Tab goes on into it, and a phone's keyboard stays down.
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        >
          <D.Title className="sr-only">{title}</D.Title>
          <D.Description className="sr-only">{title}</D.Description>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const SheetClose = D.Close;

/** "Are you sure?" for destructive or hard-to-undo actions. */
export function Confirm({ open, onOpenChange, title, body, confirmLabel, tone = 'danger', onConfirm, children, disabled }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; body: ReactNode; confirmLabel: string;
  tone?: 'danger' | 'primary'; onConfirm: () => Promise<unknown> | void; children?: ReactNode; disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} width="max-w-md" footer={<>
      <Button onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant={tone} loading={busy} disabled={disabled} onClick={async () => {
        setBusy(true);
        try { await onConfirm(); onOpenChange(false); } finally { setBusy(false); }
      }}>{confirmLabel}</Button>
    </>}>
      <div className="text-body leading-relaxed text-ink-2">{body}</div>
      {children}
    </Dialog>
  );
}

// Menus ---------------------------------------------------------------------------------------------------------

export function Menu({ trigger, children, align = 'start', label }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end'; label?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <M.Root modal={false} onOpenChange={(o) => { if (o) openedFrom(button.current); }}>
      <M.Trigger asChild aria-label={label} ref={button}>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={4} collisionPadding={8} className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-44 origin-(--radix-dropdown-menu-content-transform-origin) animate-pop-in overflow-y-auto rounded-lg bg-surface p-1 shadow-pop outline-none data-[state=closed]:animate-pop-out" onCloseAutoFocus={(e) => {
          // Back to the trigger (keyboard users keep their place), unless the chosen item moved focus somewhere on purpose.
          const a = document.activeElement as HTMLElement | null;
          if (a && a !== document.body && !a.closest('[role=menu]')) e.preventDefault();
        }}>
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

const itemCls = 'flex h-8 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-body text-ink outline-none data-[highlighted]:bg-hover data-[disabled]:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-3';

export function MenuItem({ children, onSelect, danger, disabled, shortcut, checked }: {
  children: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; shortcut?: string;
  /** The current choice among the items, marked at the right. */
  checked?: boolean;
}) {
  return (
    <M.Item className={cn(itemCls, danger && 'text-danger data-[highlighted]:bg-danger-soft [&_svg]:text-danger')} onSelect={onSelect} disabled={disabled}>
      {children}
      {shortcut && <span className="ml-auto flex gap-0.5 pl-5 pointer-coarse:hidden">{shortcut.split(' ').map((k) => <Kbd key={k}>{k}</Kbd>)}</span>}
      {checked && <Check className="ml-auto !text-accent" aria-label="Current" />}
    </M.Item>
  );
}

export function MenuRadio<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <M.RadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
      {options.map((o) => (
        <M.RadioItem key={o.value} value={o.value} className={cn(itemCls, 'pr-6')}>
          <span className="flex size-4 items-center justify-center"><M.ItemIndicator><Check className="!text-accent" /></M.ItemIndicator></span>
          {o.label}
        </M.RadioItem>
      ))}
    </M.RadioGroup>
  );
}

export const MenuSeparator = () => <M.Separator className="-mx-1 my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2 pt-1.5 pb-1 text-caption font-medium text-ink-3">{children}</M.Label>;

// Popover -------------------------------------------------------------------------------------------------------

const ClosePanel = createContext<() => void>(() => {});
/**
 * Closes the small panel this is in: for a choice that is all there was to do there, or one that opens something else.
 * Outside a small panel it does nothing.
 */
export const useClosePanel = () => useContext(ClosePanel);

/**
 * A small panel that hangs off its button. A phone has no room to hang one, so there it slides up from the bottom edge
 * with its label as the title: nothing runs off the side, and everything is in reach of the thumb.
 */
export function Popover({ label, trigger, children, open, onOpenChange, align = 'start' }: {
  /** Its title on a phone, and what a screen reader calls it anywhere. */
  label: string; trigger: ReactNode; children: ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void; align?: 'start' | 'center' | 'end';
}) {
  const phone = useMedia(PHONE);
  const [own, setOwn] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const change = (o: boolean) => {
    if (o) openedFrom(button.current);
    setOwn(o);
    onOpenChange?.(o);
  };
  const latest = useRef(change);
  latest.current = change;
  const [close] = useState(() => () => latest.current(false));
  const shown = open ?? own;
  const inside = <ClosePanel.Provider value={close}>{children}</ClosePanel.Provider>;
  if (phone) return (
    <D.Root open={shown} onOpenChange={change}>
      <D.Trigger asChild ref={button}>{trigger}</D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-scrim data-[state=closed]:animate-fade-out" />
        <D.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] max-w-lg animate-sheet-in flex-col rounded-t-2xl bg-surface pb-[max(12px,env(safe-area-inset-bottom))] shadow-dialog focus:outline-none data-[state=closed]:animate-sheet-out"
          onEscapeKeyDown={keepEscapeLocal} onInteractOutside={keepOpenForToasts}
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        >
          <div className="flex shrink-0 items-center gap-3 pt-2.5 pr-2.5 pb-1 pl-4">
            <D.Title className="min-w-0 flex-1 truncate text-title font-semibold">{label}</D.Title>
            <D.Close asChild><IconButton label="Close"><X /></IconButton></D.Close>
          </div>
          <D.Description className="sr-only">{label}</D.Description>
          <div className="min-h-0 overflow-y-auto *:!w-full">{inside}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
  return (
    <P.Root open={shown} onOpenChange={change}>
      <P.Trigger asChild ref={button}>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content aria-label={label} align={align} sideOffset={4} collisionPadding={12} className="z-50 max-h-(--radix-popover-content-available-height) origin-(--radix-popover-content-transform-origin) animate-pop-in overflow-y-auto rounded-lg bg-surface shadow-pop focus:outline-none data-[state=closed]:animate-pop-out">
          {inside}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
