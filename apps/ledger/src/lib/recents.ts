// What was opened last on this device, so search can offer the way back to it. Only which one it was (its id) is kept,
// and only in this browser.
export interface Recent { kind: 'task' | 'client' | 'schedule'; id: string }

const KEY = 'ledger-recent';
const KEEP = 12;
const KINDS = ['task', 'client', 'schedule'];

/** The list with this one at the front, each only once. */
export const withRecent = (list: Recent[], r: Recent, keep = KEEP): Recent[] =>
  [r, ...list.filter((x) => x.kind !== r.kind || x.id !== r.id)].slice(0, keep);

/** Reads the stored list; anything else than a list of recents counts as none. */
export function parseRecents(raw: string | null): Recent[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((r): r is Recent => !!r && typeof r.id === 'string' && KINDS.includes(r.kind)).map(({ kind, id }) => ({ kind, id })) : [];
  } catch { return []; }
}

export function recents(): Recent[] {
  try { return parseRecents(localStorage.getItem(KEY)); } catch { return []; }
}

export function visited(r: Recent) {
  try { localStorage.setItem(KEY, JSON.stringify(withRecent(recents(), r))); } catch { /* storage is off: search just has no recents */ }
}
