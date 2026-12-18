import { addRecent, parseRecent } from '../core/recent.ts';

// Recent searches live on this device only (a few words, no mail). Storage may be refused (private window, full): then there are none, and nothing breaks.
const KEY = 'post.recentSearches';

export function loadRecent(): string[] {
  try { return parseRecent(localStorage.getItem(KEY)); } catch { return []; }
}

export function rememberSearch(q: string): string[] {
  const next = addRecent(loadRecent(), q);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* not kept: nothing else changes */ }
  return next;
}

export function forgetSearches(): string[] {
  try { localStorage.removeItem(KEY); } catch { /* nothing to forget */ }
  return [];
}

export function forgetSearch(q: string): string[] {
  const next = loadRecent().filter((x) => x.toLowerCase() !== q.toLowerCase());
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* as above */ }
  return next;
}
