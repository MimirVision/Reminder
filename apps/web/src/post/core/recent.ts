// The searches you made last, so the Search screen can offer them again. Pure (the screen keeps the list on the phone).

export const RECENT_MAX = 8;

/** What is kept of a search: spaces squeezed, nothing shorter than two letters, nothing absurdly long. */
export function cleanSearch(q: string): string {
  return q.replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** A saved list read back: only searches, no duplicates, at most `RECENT_MAX`. A damaged value gives an empty list. */
export function parseRecent(raw: unknown): string[] {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string') continue;
    const q = cleanSearch(x);
    if (q.length >= 2 && !out.some((o) => o.toLowerCase() === q.toLowerCase())) out.push(q);
    if (out.length >= RECENT_MAX) break;
  }
  return out;
}

/** The list with this search first (the same search typed in other capitals moves instead of repeating). */
export function addRecent(list: string[], q: string): string[] {
  const clean = cleanSearch(q);
  if (clean.length < 2) return list;
  return [clean, ...list.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, RECENT_MAX);
}
