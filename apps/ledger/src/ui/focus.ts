// Where the keyboard goes when a dialog, a panel or a menu closes: back to what opened it. When that was itself in one
// that is gone by then (a menu's "Edit details"), to what opened that one, so nobody has to start from the top of the page.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

type Focusable = HTMLElement | SVGElement;
const LAYER = '[role=dialog],[role=menu]';
/** What the latest one was opened from, then what that was opened from, and so on. */
let trail: Focusable[] = [];

/** Notes what a menu, a panel or a dialog is being opened from. */
export function openedFrom(el: Element | null): Focusable[] {
  const from = el && el !== document.body ? [el as Focusable] : [];
  trail = [...from, ...(el?.closest(LAYER) ? trail : [])].slice(0, 6);
  return trail;
}

/**
 * For a dialog that is opened from anywhere: what to do with the focus as it closes (its onCloseAutoFocus). `first` is
 * a better place than what opened it, when there is one: the row of the task you ended up on.
 */
export function useReturnFocus(open: boolean, first?: () => Focusable | null | undefined) {
  const back = useRef<Focusable[]>([]);
  // In time: the dialog's content, which takes the focus, is only added after this.
  useLayoutEffect(() => { if (open) back.current = openedFrom(document.activeElement); }, [open]);
  return (e: Event) => {
    e.preventDefault();
    // Something took it on purpose in the meantime (another dialog, a field): it keeps it.
    if (document.activeElement && document.activeElement !== document.body) return;
    [first?.(), ...back.current].find((el) => el?.isConnected)?.focus({ preventScroll: true });
  };
}

/**
 * An open tooltip takes the first Escape for itself. In a dialog that would make closing it a matter of pressing twice
 * whenever the mouse rests on a button, so the dialog that has the focus closes along with the tooltip.
 */
export function useEscapeWithTip(open: boolean, box: RefObject<HTMLElement | null>, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      const at = document.activeElement;
      if (e.key !== 'Escape' || !box.current || at?.closest(LAYER) !== box.current || at.closest('[data-escape-local]')) return;
      if (document.querySelector('[role=tooltip]')) latest.current();
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [open, box]);
}
