// A client's initials on a colour of its own. The colour comes from the client's id, so it is the same everywhere
// (the sidebar, lists, the client's page) and stays when the client is renamed.
import type { CSSProperties } from 'react';
import { cn } from './cn';

const HUES = 8;
const hue = (id: string) => { const h = [...id].reduce((a, c) => (a * 17 + c.charCodeAt(0)) >>> 0, 2); return (((h >>> 5) ^ h) >>> 0) % HUES + 1; };

/** "Nordvik Snekkeri AS" → "NS", "Hagen & Lie Advokater DA" → "HL", "Fjordlys AS" → "F". */
export function initials(name: string, n = 2): string {
  const words = name.replace(/\s+(AS|ASA|ENK|DA|ANS|SA|BA|NUF|STI)$/i, '').split(/[\s\-/]+/).filter((w) => /^[\p{L}\d]/u.test(w));
  return words.slice(0, n).map((w) => [...w][0].toLocaleUpperCase('nb')).join('') || '?';
}

const SIZE = {
  xs: 'size-[18px] rounded-[5px] text-micro',
  sm: 'size-6 rounded-[7px] text-micro',
  md: 'size-8 rounded-[9px] text-caption',
  lg: 'size-11 rounded-xl text-title',
};

export function ClientAvatar({ id, name, size = 'sm', onDark, className }: {
  id: string; name: string; size?: keyof typeof SIZE;
  /** On the sidebar, which is dark in both themes. */
  onDark?: boolean; className?: string;
}) {
  return (
    <span aria-hidden style={{ '--av': `var(--av-${hue(id)})` } as CSSProperties}
      className={cn('inline-flex shrink-0 items-center justify-center font-semibold tracking-[-0.02em] select-none', SIZE[size], onDark ? 'avatar-dark' : 'avatar', className)}>
      {initials(name, size === 'xs' ? 1 : 2)}
    </span>
  );
}
