import { useEffect, useRef, useState } from 'react';
import { shouldLock } from '../core/lock.ts';
import type { Settings } from '../core/settings.ts';
import { forgetLockKey, hasLockKey, setShut, unlockWithPhone } from './lock.ts';
import { useC } from './ctx.tsx';
import { Mark } from './ui.tsx';

/**
 * The screen lock and the cover. While Post is not on screen the content is covered (what the phone shows in its app switcher is then not your mail),
 * and when it comes back after the chosen time, Face ID, Touch ID or the passcode is asked for before anything is shown.
 * `drawn` says whether the app itself is there: not before the first unlock (nothing of your mail is put on screen, not even underneath), but from then
 * on it stays, hidden and out of reach under the lock, so unlocking comes back to the very same place with everything you had typed.
 */
export function useLock(settings: Pick<Settings, 'lockAfter' | 'coverScreen'>, ready: boolean): { locked: boolean; drawn: boolean; covered: boolean; unlock: () => void } {
  const enabled = settings.lockAfter !== null && hasLockKey();
  // 'new': this visit has not been opened with the phone's say-so. Until the saved settings are read nothing is known, so nothing is asked; a lock found
  // then is asked for at once (opening Post is also coming back to it), and one turned on during the visit does not shut it. 'shut': locked again since.
  const [state, setState] = useState<'new' | 'open' | 'shut'>('new');
  const [covered, setCovered] = useState(false);
  const locked = enabled && state !== 'open';
  const left = useRef<number | null>(null);
  const at = useRef<HTMLElement | null>(null);   // where the cursor was when Post was left
  const live = useRef({ enabled, locked, after: 0, cover: false });
  live.current = { enabled, locked, after: settings.lockAfter ?? 0, cover: settings.coverScreen };

  useEffect(() => { if (ready && !enabled) setState('open'); }, [ready, enabled]);

  useEffect(() => {
    const away = () => {
      left.current = left.current ?? Date.now();
      if (!live.current.locked) at.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      if (live.current.enabled) setShut(true); // decided when it comes back; nothing may count as looked at before that
      if (live.current.enabled || live.current.cover) setCovered(true);
    };
    const back = () => {
      setCovered(false);
      const was = left.current; left.current = null;
      if (shouldLock({ enabled: live.current.enabled, hiddenAt: was, now: Date.now(), afterMin: live.current.after })) setState((x) => (x === 'open' ? 'shut' : x));
      else if (!live.current.locked) setShut(false);
    };
    const onVis = () => (document.visibilityState === 'hidden' ? away() : back());
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', away);
    window.addEventListener('pageshow', back);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', away); window.removeEventListener('pageshow', back); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    setShut(locked);
    if (locked) return;
    const el = at.current; at.current = null;
    if (el?.isConnected && (!document.activeElement || document.activeElement === document.body)) el.focus({ preventScroll: true });
  }, [ready, locked]);

  return { locked, drawn: !locked || state === 'shut', covered, unlock: () => setState('open') };
}

/** What is shown over Post while it is locked. */
export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const c = useC();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const tried = useRef(false);
  const ask = async () => {
    if (busy) return;
    setBusy(true); setSaid(null);
    const r = await unlockWithPhone();
    setBusy(false);
    if (r.ok) onUnlock(); else setSaid(r.message);
  };
  // Asked for as soon as it is shown, once. Some phones only ask after a tap, and then the button is the way.
  useEffect(() => { if (tried.current) return; tried.current = true; void ask(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The keys belong to this screen: the shortcuts of the app underneath (archive, delete, Ctrl+K ...) must not hear them. (Tab, Enter and Space still work on the buttons.)
  useEffect(() => {
    const mine = (e: KeyboardEvent) => e.stopImmediatePropagation();
    window.addEventListener('keydown', mine, true);
    return () => window.removeEventListener('keydown', mine, true);
  }, []);
  return (
    <div className="lockscreen" role="dialog" aria-modal="true" aria-label="Post is locked">
      <div className="mark"><Mark size={44} /></div>
      <h1 className="h2">Post is locked</h1>
      <p>Your mail is kept out of sight until this device knows it is you.</p>
      <button className="cta" onClick={() => void ask()} disabled={busy} autoFocus>{busy ? 'Asking…' : 'Unlock'}</button>
      {said && <p className="lockerr" role="alert">{said}</p>}
      <button className="link" onClick={() => { if (confirm('Sign out of Post on this device? Your mail stays in Outlook, and you can sign in again.')) { forgetLockKey(); c.forgetEverything(); onUnlock(); } }}>Cannot unlock? Sign out on this device</button>
    </div>
  );
}
