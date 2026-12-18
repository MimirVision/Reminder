import { addStats, NO_STATS, parseStats, type PrivacyStats } from '../core/privacystats.ts';

// The numbers on the Privacy page live on this device only (a few counts and message keys, no mail).
const KEY = 'post.privacyStats';

export function loadStats(): PrivacyStats {
  try { return parseStats(localStorage.getItem(KEY)); } catch { return NO_STATS; }
}

/** A message was opened with `trackers` blocked in it and `links` cleaned. Counted once per message. */
export function noteProtected(key: string, got: { trackers: number; links: number }): void {
  const next = addStats(loadStats(), key, got);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* not kept: nothing else changes */ }
}

export function resetStats(): PrivacyStats {
  try { localStorage.removeItem(KEY); } catch { /* nothing to reset */ }
  return NO_STATS;
}
