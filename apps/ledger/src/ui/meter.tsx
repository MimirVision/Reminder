// How far something has come: a ring with its number in the middle, or a bar. Both draw nothing at zero (a rounded
// line of no length still shows as a dot, which looks like the first step is done).
import type { ReactNode } from 'react';
import { cn } from './cn';

const part = (value: number, total: number) => (total > 0 ? Math.min(1, Math.max(0, value / total)) : 0);
const TONE = { ok: 'var(--c-ok)', accent: 'var(--c-accent)', warn: 'var(--c-warn)', danger: 'var(--c-danger)' } as const;
export type MeterTone = keyof typeof TONE;

export function Ring({ value, total, size = 52, stroke = 6, tone = 'ok', label, children, className }: {
  value: number; total: number; size?: number; stroke?: number; tone?: MeterTone;
  /** What a screen reader says; without it the ring is decoration beside its own text. */
  label?: string; children?: ReactNode; className?: string;
}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = part(value, total);
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TONE[tone]} strokeWidth={stroke} strokeLinecap={p < 1 ? 'round' : 'butt'}
          strokeDasharray={`${p * c} ${c}`} opacity={p > 0 ? 1 : 0} className="transition-[stroke-dasharray,stroke] duration-500 ease-out-soft" />
      </svg>
      {children && <span className="absolute inset-0 flex flex-col items-center justify-center">{children}</span>}
    </span>
  );
}

export function Bar({ value, total, tone = 'accent', label, className }: { value: number; total: number; tone?: MeterTone; label?: string; className?: string }) {
  const p = part(value, total);
  return (
    <span className={cn('block h-1.5 overflow-hidden rounded-full bg-track', className)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <span className="block h-full rounded-full transition-[width,background-color] duration-500 ease-out-soft" style={{ width: `${p * 100}%`, background: TONE[tone] }} />
    </span>
  );
}
