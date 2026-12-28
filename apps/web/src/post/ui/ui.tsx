import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject, type UIEvent } from 'react';
import { initials, senderHue } from '../core/format.ts';
import type { Kind, Mail } from '../core/types.ts';
import { useWide } from './ctx.tsx';

const P: Record<string, string> = {
  back: 'm15 6-6 6 6 6',
  chev: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  check: 'm5 12 5 5L20 7',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M20 20l-3.5-3.5M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
  select: 'm4 7 2 2 3-3M4 17l2 2 3-3M13 8h7M13 18h7',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  archive: 'M3 4h18v4H3zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  reply: 'M9 7 4 12l5 5M4 12h9a7 7 0 0 1 7 7v1',
  replyAll: 'M7 7 2 12l5 5M12 7 7 12l5 5M7 12h6a7 7 0 0 1 7 7v1',
  forward: 'm15 7 5 5-5 5M20 12h-9a7 7 0 0 0-7 7v1',
  bellOff: 'M6.5 6.5A6 6 0 0 1 18 8c0 3 .7 5 1.6 6.5M3 17h12M10.3 21a1.9 1.9 0 0 0 3.4 0M3 3l18 18',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  more: 'M4.4 12a.6.6 0 1 0 1.2 0a.6.6 0 1 0-1.2 0M11.4 12a.6.6 0 1 0 1.2 0a.6.6 0 1 0-1.2 0M18.4 12a.6.6 0 1 0 1.2 0a.6.6 0 1 0-1.2 0',
  paperclip: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
  print: 'M7 9V3h10v6M7 17H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-3M7 14h10v7H7z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  send: 'm22 2-7 20-4-9-9-4zM22 2 11 13',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z',
  warn: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M2 9a15 15 0 0 1 20 0',
  home: 'M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 7l9 6 9-6',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  sliders: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h14M20 18h0M14 4v4M6 10v4M18 16v4',
  skip: 'm9 6 6 6-6 6',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  receipt: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1zM16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11',
  tag: 'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4zM7.5 7.5h.01',
  sparkle: 'M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8zM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z',
  download: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  share: 'M12 15V3m0 0L8 7m4-4 4 4M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8',
  minus: 'M5 12h14',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  pulse: 'M3 12h4l2.5-6 4 12 2.5-6H21',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  shield: 'M12 21.5c5-2 8-5.2 8-10v-6L12 3 4 5.5v6c0 4.8 3 8 8 10zM9 11.5l2.2 2.2 4.3-4.2',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  updown: 'm8 9.5 4-4 4 4M8 14.5l4 4 4-4', // one of a few to choose from, as opposed to `chev`: a page behind it
  moon: 'M20.5 13.4A8.5 8.5 0 1 1 10.6 3.5a6.7 6.7 0 0 0 9.9 9.9z',
  drop: 'M12 3.2s6.6 6.4 6.6 11.1a6.6 6.6 0 0 1-13.2 0C5.4 9.6 12 3.2 12 3.2z',
  text: 'm2.5 18.5 5-13 5 13M4.2 14.2h6.6M21.5 11.5v7M21.5 15a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0z',
  rows: 'M5 4.5h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM5 13.5h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  undo: 'M9 14.5 4 9.5l5-5M4 9.5h10.2a5.5 5.5 0 0 1 0 11H11',
  sign: 'M3 16.5c3.2-.6 7.6-6.6 7-10.4-.3-1.9-2.7-1.7-3 .7-.4 3.6 1.2 9.2 3.5 9.2 1.7 0 1.9-3.6 3.3-3.6 1.2 0 .7 2.6 2.1 2.6 1 0 1.2-1.3 2.2-1.3.9 0 1 1.1 2.9 1.1M4 20.5h16',
  exit: 'M10 20.5H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h4M15.5 16.5 20 12l-4.5-4.5M20 12H9.5',
  cards: 'M8 5h8M6 9h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', // a card with the next one behind it: Triage mode
};

/** The icon of each tab, so the sidebar, the sheets and the settings agree. */
export const KIND_ICON: Record<Kind, string> = { person: 'user', transaction: 'receipt', update: 'bell', promo: 'tag' };

export function Icon({ n, size = 22, className }: { n: keyof typeof P | string; size?: number; className?: string }) {
  return <svg className={`ic${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={P[n] ?? ''} /></svg>;
}

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect x="5" y="9" width="30" height="22" rx="3" fill="#fff" />
      <path d="M6 11l14 11L34 11" fill="none" stroke="#C8431F" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The colour of a sender's avatar: its hue, from the address. The stylesheet turns it into a tint that is checked for contrast (see avatarTone). */
export const avatarHue = (address: string, name = ''): CSSProperties => ({ '--h': senderHue(address, name) } as CSSProperties);

/** Circle = a person, rounded square = anything automatic (transaction, update, promotion). Every sender has their own tint, so people are easy to tell apart; unread and the account have their own marks (the dot and the small letter). */
export function Avatar({ m, badge }: { m: Pick<Mail, 'fromName' | 'fromAddress' | 'kind'>; badge?: { letter: string; colour: string } | null }) {
  const person = m.kind === 'person';
  const letters = initials(m.fromName, m.fromAddress);
  return (
    <div className="avw">
      <div className={`av${person ? '' : ' sq'}`} style={avatarHue(m.fromAddress, m.fromName)}>{letters === '?' ? <Icon n="user" size={20} /> : letters}</div>
      {badge && <span className="ab" style={{ background: badge.colour }} aria-label={`Account ${badge.letter}`}>{badge.letter}</span>}
    </div>
  );
}

// ---- dialogs and the keyboard ---------------------------------------------------------------------------------------------------------

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const dialogs: HTMLElement[] = []; // open dialogs, the newest last: only the newest holds the Tab key

/**
 * What a dialog owes the keyboard: Tab stays inside the topmost one (it never wanders to the page behind it), and when it closes the focus goes
 * back to what had it before (the button that opened it), so a person on a keyboard or a screen reader is not dropped at the top of the page.
 */
export function useDialog(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogs.push(el);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || dialogs[dialogs.length - 1] !== el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
      const active = document.activeElement;
      if (!items.length) { e.preventDefault(); el.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (!el.contains(active) || (active === el && !e.shiftKey)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && (active === first || active === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = dialogs.indexOf(el);
      if (i >= 0) dialogs.splice(i, 1);
      // Back to where the person was, unless something else has already taken the focus on purpose.
      if (before && before.isConnected && (!document.activeElement || document.activeElement === document.body || el.contains(document.activeElement))) before.focus({ preventScroll: true });
    };
  }, [ref]);
}

/** Where something that floats over a whole screen (the file viewer, a question from inside a message) is drawn: with the app, so the screen lock hides it too. */
export const overlay = (): Element => document.querySelector('.inside') ?? document.body;

/**
 * A sheet over the screen. It slides away when it is closed (its x, Escape, the dark area, or dragging its handle down on a phone) instead of vanishing.
 * Closing from inside (a choice that closes it) still just ends it: the parent decides that. `sub`: a quiet line under the title.
 * `must`: it cannot be walked away from (a question that needs its answer, or something is being saved), so nothing but a choice in it closes it.
 */
export function Sheet({ title, sub, onClose, children, action, must = false }: { title: string; sub?: string; onClose: () => void; children: ReactNode; action?: ReactNode; must?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y: number; t: number; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isWide = useWide();
  useDialog(ref);
  const wide = () => isWide;
  const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const close = () => {
    if (closing || must) return;
    if (still()) { onClose(); return; }
    setClosing(true);
    timer.current = setTimeout(onClose, 190);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => { window.removeEventListener('keydown', onKey); if (timer.current) clearTimeout(timer.current); };
  }, []);
  const down = (e: React.PointerEvent) => { if (wide() || must) return; drag.current = { y: e.clientY, t: e.timeStamp, id: e.pointerId }; setDragging(true); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { const g = drag.current; if (g) setDy(Math.max(0, e.clientY - g.y)); };
  const up = (e: React.PointerEvent) => {
    const g = drag.current; drag.current = null; setDragging(false);
    if (!g) return;
    const d = Math.max(0, e.clientY - g.y), speed = d / Math.max(1, e.timeStamp - g.t);
    if (d > 90 || (d > 24 && speed > 0.6)) close(); else setDy(0);
  };
  const phone = !wide();
  const style = phone && (dy > 0 || closing) ? { transform: `translateY(${closing ? '110%' : `${dy}px`})`, transition: dragging ? 'none' : 'transform .2s ease', animation: 'none' } : undefined;
  return (
    <>
      <div className={`scrim${closing ? ' out' : ''}`} style={dy > 0 && !closing ? { opacity: Math.max(0.2, 1 - dy / 400), animation: 'none' } : undefined} onClick={close} />
      <div className={`sheet${closing ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1} style={style}>
        <div className="grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <div className="shh">
          <div className="sht"><h2 className="h3">{title}</h2>{sub && <p>{sub}</p>}</div>
          {action}
          {!must && <button type="button" className="shx" aria-label="Close" onClick={close}><Icon n="x" size={18} /></button>}
        </div>
        {children}
      </div>
    </>
  );
}

export function Banner({ tone = 'warn', icon = 'warn', children, action }: { tone?: 'warn' | 'bad' | 'ok'; icon?: string; children: ReactNode; action?: ReactNode }) {
  return <div className={`bn bn-${tone}`} role="status"><Icon n={icon} size={18} /><div>{children}</div>{action}</div>;
}

/** A setting with a few choices: the row shows the chosen one, and a tap opens the phone's own list. */
export function Pick<T extends string>({ icon, label, value, options, onChange }: { icon?: string; label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const shown = options.find(([v]) => v === value)?.[1] ?? '';
  return (
    <label className="it pick">
      {icon && <span className="ico"><Icon n={icon} /></span>}<span className="rw">{label}</span>
      <span className="v">{shown}<Icon n="updown" /></span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

/** A row that opens something, does something, or (without `onClick`) only says something. `end`: the mark at its right; none for a row that does something at once. */
export function Item({ icon, label, sub, value, end = 'chev', danger = false, disabled, onClick }: { icon?: string; label: ReactNode; sub?: ReactNode; value?: ReactNode; end?: string | null; danger?: boolean; disabled?: boolean; onClick?: () => void }) {
  const mark = onClick ? end : null;
  const inner = <>{icon && <span className="ico"><Icon n={icon} /></span>}<span className="rw">{label}{sub && <small>{sub}</small>}</span>{(value !== undefined || mark) && <span className="v">{value}{mark && <Icon n={mark} />}</span>}</>;
  return onClick ? <button type="button" className={`it${danger ? ' danger' : ''}`} disabled={disabled} onClick={onClick}>{inner}</button> : <div className="it">{inner}</div>;
}

/** A row with something that is on or off. */
export function Toggle({ icon, label, on, onChange }: { icon?: string; label: string; on: boolean; onChange: (v: boolean) => void }) {
  return <div className="it">{icon && <span className="ico"><Icon n={icon} /></span>}<span className="rw">{label}</span><Switch on={on} onChange={onChange} label={label} /></div>;
}

/**
 * The frame of a settings page: the way back, the title, and what is on the page. The big title scrolls away with the page; then a small one stands in
 * the bar, with a line under it, so what goes by never looks cut off. `aside` (on a computer): what stands beside the page. `keep`: where the page was
 * scrolled to, for coming back to it. `onScrolled` gets the part that scrolls: on a phone the page under the bar, on a computer the whole pane.
 */
export function Page({ title, sub, back, onBack, aside, keep, onScrolled, children }: { title: string; sub?: string; back: string; onBack: () => void; aside?: ReactNode; keep?: RefObject<number>; onScrolled?: (el: HTMLElement) => void; children: ReactNode }) {
  const pane = useRef<HTMLDivElement>(null), area = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  useLayoutEffect(() => { if (keep?.current) for (const el of [pane.current, area.current]) if (el) el.scrollTop = keep.current; }, [keep]);
  const moved = (e: UIEvent<HTMLElement>) => {
    const el = e.currentTarget;
    if (e.target !== el) return; // something inside the page that scrolls by itself (a text field)
    setPast(el.scrollTop > 40);
    if (keep) keep.current = el.scrollTop;
    onScrolled?.(el);
  };
  const head = <div className="ttl"><h1 className="h1">{title}</h1>{sub && <p className="sub">{sub}</p>}</div>;
  return (
    <div className={`pg page${aside ? ' split' : ''}`} ref={pane} onScroll={moved}>
      <div className={`nav${past ? ' past' : ''}`}><button type="button" className="back" onClick={onBack}><Icon n="back" />{back}</button><span className="h3 nav-title nav-t" aria-hidden="true">{title}</span></div>
      {aside
        ? <>{head}<div className="set-grid">{aside}<div className="scroll">{children}</div></div></>
        : <div className="scroll" ref={area} onScroll={moved}>{head}{children}</div>}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`sw${on ? ' on' : ''}`} onClick={() => onChange(!on)} />;
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

/** A note under a setting: one short line, and the whole explanation a tap away. */
export function Hint({ short, children }: { short: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (useWide()) return <p className="note">{children}</p>; // a computer has room: the whole note, no "Learn more"
  return (
    <p className="note">
      {open ? children : short}{' '}
      <button type="button" className="more-hint" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Learn more'}</button>
    </p>
  );
}


/** A round tinted icon above an empty screen's title: it says what the screen is for before you read a word. */
export function EmptyIcon({ n }: { n: string }) { return <span className="eico" aria-hidden="true"><Icon n={n} size={30} /></span>; }
