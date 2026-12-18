// Where a list was scrolled to when it was left for a message, so that coming back lands in the same place instead of at the top. Kept only while Post
// is open, and only for a little while: after half an hour the list is as good as new, and so is the top of it.

const KEEP_MS = 30 * 60_000;
const spots = new Map<string, { top: number; limit?: number; at: number }>();

export function spotOf(key: string, now = Date.now()): { top: number; limit?: number } | undefined {
  const s = spots.get(key);
  if (!s) return undefined;
  if (now - s.at > KEEP_MS) { spots.delete(key); return undefined; }
  return { top: s.top, limit: s.limit };
}

export function keepSpot(key: string, top: number, limit?: number, now = Date.now()): void {
  spots.delete(key);
  if (top <= 8) return; // at the top is where a list starts anyway
  spots.set(key, { top: Math.round(top), limit, at: now });
  while (spots.size > 30) spots.delete(spots.keys().next().value!);
}

export function forgetSpot(key: string): void { spots.delete(key); }
