import type { ReactNode } from 'react';
import { Tooltip as T } from 'radix-ui';

export function TipProvider({ children }: { children: ReactNode }) {
  return <T.Provider delayDuration={450} skipDelayDuration={250} disableHoverableContent>{children}</T.Provider>;
}

/**
 * A short label on hover and on keyboard focus, with the shortcut when there is one. An addition, never the only place
 * something is said: the control keeps a name of its own.
 */
export function Tip({ label, keys, side = 'bottom', children }: { label: ReactNode; keys?: string; side?: 'top' | 'bottom' | 'left' | 'right'; children: ReactNode }) {
  return (
    <T.Root>
      {/* Focus that comes back by itself (a menu or dialog that closed) doesn't count: only arriving with the keyboard does. */}
      <T.Trigger asChild onFocus={(e) => { if (!e.currentTarget.matches(':focus-visible')) e.preventDefault(); }}>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} collisionPadding={8}
          className="pointer-events-none z-[90] flex max-w-72 origin-(--radix-tooltip-content-transform-origin) animate-pop-in items-center gap-2 rounded-md bg-side-active px-2 py-1 text-caption font-medium text-side-ink shadow-pop print:hidden">
          {label}
          {keys && <span className="flex gap-0.5">{keys.split(' ').map((k) => (
            <kbd key={k} className="inline-flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-white/15 px-1 font-sans text-micro font-medium text-side-ink-2">{k}</kbd>
          ))}</span>}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
