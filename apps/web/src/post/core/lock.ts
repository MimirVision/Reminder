// The screen lock: when Post asks for Face ID, Touch ID or the passcode again. It keeps casual eyes out of the mail; it is not encryption (what Post keeps on the phone is not scrambled).

/** Whether Post must be locked now: it was left (`hiddenAt`) for at least `afterMin` minutes. Never left, or no lock, is never locked here (the first opening is the caller's own check). */
export function shouldLock(o: { enabled: boolean; hiddenAt: number | null; now: number; afterMin: number }): boolean {
  if (!o.enabled || o.hiddenAt === null) return false;
  return o.now - o.hiddenAt >= o.afterMin * 60_000;
}

export const LOCK_LABEL: Record<number, string> = { 0: 'Right away', 1: 'After 1 minute', 5: 'After 5 minutes', 15: 'After 15 minutes' };
