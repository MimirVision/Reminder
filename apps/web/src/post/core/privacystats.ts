// How much Post has kept from watchers, for the Privacy page. Kept on this device only. Pure; the screen keeps the numbers.

export interface PrivacyStats {
  trackers: number; messages: number; links: number;
  /** Messages already counted, newest last (so opening one twice does not count it twice). */
  seen: string[];
  /** 2 since `links` counts links. The first version counted the codes taken out of them (one link with four codes was "4 links"), so its number is not carried on. */
  v: 2;
}
export const NO_STATS: PrivacyStats = { trackers: 0, messages: 0, links: 0, seen: [], v: 2 };
const KEEP = 400;

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function parseStats(raw: unknown): PrivacyStats {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return NO_STATS; } }
  if (!v || typeof v !== 'object') return NO_STATS;
  const o = v as Record<string, unknown>;
  return { trackers: n(o.trackers), messages: n(o.messages), links: o.v === 2 ? n(o.links) : 0, seen: Array.isArray(o.seen) ? o.seen.filter((k): k is string => typeof k === 'string').slice(-KEEP) : [], v: 2 };
}

/** Counts a message once: `trackers` blocked in it and `links` cleaned. A message that had neither is not counted at all. */
export function addStats(s: PrivacyStats, key: string, got: { trackers: number; links: number }): PrivacyStats {
  if (!(got.trackers > 0 || got.links > 0) || s.seen.includes(key)) return s;
  return { trackers: s.trackers + got.trackers, links: s.links + got.links, messages: s.messages + 1, seen: [...s.seen, key].slice(-KEEP), v: 2 };
}
