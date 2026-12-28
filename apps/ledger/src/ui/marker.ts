// For a row where one item is chosen (tabs, segmented controls): the marker that slides to it, and the arrow keys.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

/** Where the chosen item sits inside a row, for a marker that slides between items. */
export function useMarker(selector: string, value: string | undefined) {
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const on = el.querySelector<HTMLElement>(selector);
      setAt((was) => (!on ? null : was?.left === on.offsetLeft && was.width === on.offsetWidth ? was : { left: on.offsetLeft, width: on.offsetWidth }));
    };
    measure();
    // Counts change and fonts arrive: the marker follows the size of the items, not only which one is chosen.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [selector, value]);
  return [row, at] as const;
}

/** Left/Right, Home and End move to another item and choose it, as in every tab bar and radio group. In a list that stands upright, Up/Down do too. */
export function arrowKeys(selector: string, upright = false) {
  const next = upright ? ['ArrowRight', 'ArrowDown'] : ['ArrowRight'], back = upright ? ['ArrowLeft', 'ArrowUp'] : ['ArrowLeft'];
  return (e: KeyboardEvent<HTMLElement>) => {
    if (![...next, ...back, 'Home', 'End'].includes(e.key) || !(e.target as HTMLElement).matches(selector)) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)];
    const i = all.indexOf(e.target as HTMLElement);
    const to = e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : all[(i + (next.includes(e.key) ? 1 : -1) + all.length) % all.length];
    e.preventDefault();
    to?.focus();
    to?.click();
  };
}
