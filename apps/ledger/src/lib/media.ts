import { useSyncExternalStore } from 'react';

/** Follows a media query, for what CSS alone can't decide (which navigation to draw, not just how it looks). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (on) => { const m = window.matchMedia(query); m.addEventListener('change', on); return () => m.removeEventListener('change', on); },
    () => window.matchMedia(query).matches,
  );
}

/** From 1200px: room for the full sidebar beside the work. Narrower (a tablet on its side, half a screen) gets the rail. */
export const WIDE = '(min-width: 75rem)';
/** Below 768px: a phone, with its navigation at the bottom. */
export const PHONE = '(max-width: 47.99rem)';
