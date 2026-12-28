// Small display helpers: dates, names, initials. Deterministic given `now`, so they are testable.

const DAY = 86_400_000;

export function dayStart(d: Date): number { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

/** "08:42" today, "Sun" within the last week, "28 Sep" before that, "28 Sep 2025" in other years. */
export function shortTime(iso: string, now: Date = new Date(), locale = 'en-GB'): string {
  const d = new Date(iso);
  const days = Math.round((dayStart(now) - dayStart(d)) / DAY);
  if (days <= 0) return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  if (days < 7) return d.toLocaleDateString(locale, { weekday: 'short' });
  return d.toLocaleDateString(locale, d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The time on a row that sits under its own day (Today, Yesterday, Monday): the clock, because the day is already written above it. Older rows sit under a month, and say the date. */
export function rowTime(iso: string, now: Date = new Date(), locale = 'en-GB'): string {
  const days = Math.round((dayStart(now) - dayStart(new Date(iso))) / DAY);
  return days >= 1 && days < 7 ? shortTime(iso, new Date(iso), locale) : shortTime(iso, now, locale);
}

/** The section a message sits under in the list: Today, Yesterday, This week, or the month. */
export function dayGroup(iso: string, now: Date = new Date(), locale = 'en-GB'): string {
  const d = new Date(iso);
  const days = Math.round((dayStart(now) - dayStart(d)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(locale, { weekday: 'long' });
  return d.toLocaleDateString(locale, d.getFullYear() === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' });
}

export function initials(name: string, address = ''): string {
  // Letters only, whole characters (an emoji or an accented capital is not cut in half), so "(Ola)", "Larsen, Anna" and "😀 Kari" give clean initials.
  const first = (word: string) => [...word].find((ch) => /[\p{L}\p{N}]/u.test(ch));
  const split = (text: string) => text.split(/[\s._-]+/).filter((p) => first(p));
  // A name with no letter in it at all (only emoji or marks) gives nothing to take initials from: the address is used instead.
  let parts = split(name.trim() || address.split('@')[0]);
  if (!parts.length) parts = split(address.split('@')[0]);
  if (!parts.length) return '?';
  if (parts.length === 1) return [...parts[0]].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).slice(0, 2).join('').toUpperCase();
  return (first(parts[0])! + first(parts[parts.length - 1])!).toUpperCase();
}

/** The hues an avatar can have: ten, spread round the colour wheel so the people who write to you are easy to tell apart at a glance. */
export const AVATAR_HUES = [4, 30, 46, 96, 150, 176, 204, 226, 266, 318] as const;

/** Which hue a sender gets. It comes from the address (a display name changes, an address does not), so one sender is always the same colour. */
export function senderHue(address: string, name = ''): number {
  const key = (address.trim() || name.trim()).toLowerCase();
  let h = 0x811c9dc5; // FNV-1a: small, and the same everywhere
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return AVATAR_HUES[(h >>> 0) % AVATAR_HUES.length];
}

export function displayName(name: string, address: string): string {
  return name.trim() || address;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / 1024 / 1024;
  if (mb < 1000) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(mb < 10_000 ? 1 : 0)} GB`;
}
