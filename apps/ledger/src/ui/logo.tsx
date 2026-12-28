/** Ledger's mark, the same letterform as the app icon. `inverted` is for dark ground (the sidebar). */
export function Logo({ size = 28, inverted }: { size?: number; inverted?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <rect width="64" height="64" rx="16" fill={inverted ? '#f5f4f0' : '#18191d'} />
      <path d="M24 16v32h18" fill="none" stroke={inverted ? '#18191d' : '#f5f4f0'} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
