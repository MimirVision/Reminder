import { useContext, useEffect, useRef, useState } from 'react';
import { folderKey, mailCounts, type Controller } from '../core/controller.ts';
import { themeVars } from '../core/settings.ts';
import { Compose } from './Compose.tsx';
import { FolderList, FoldersScreen } from './Folders.tsx';
import { Inbox } from './Inbox.tsx';
import { Later, Search } from './SearchLater.tsx';
import { Reader } from './Reader.tsx';
import { Triage } from './Triage.tsx';
import { SettingsPage } from './Settings.tsx';
import { AccountsSheet } from './Accounts.tsx';
import { ErrorBoundary } from './Crash.tsx';
import { Connecting, Login, SignedInElsewhere, SignInFailed, WaitingForMicrosoft, cleanUrl, readCallback } from './signin.tsx';
import { Desktop } from './Desktop.tsx';
import { Ctx, folderTitle, go, targetOfRoute, useC, useDark, useRoute, useS, useWide } from './ctx.tsx';
import type { State } from '../core/controller.ts';
import type { Route } from '../core/route.ts';
import { Mark } from './ui.tsx';
import { LockScreen, useLock } from './Lock.tsx';
import { healthInput } from './Health.tsx';
import { copyText } from './recover.ts';
import { healthReport } from '../core/health.ts';

function Toasts() {
  const s = useS();
  const c = useC();
  const [copied, setCopied] = useState<number | null>(null);
  const route = useRoute();
  // A message that is ending slides down for a moment instead of vanishing (and cannot be tapped meanwhile).
  const [shown, setShown] = useState(s.toast);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (s.toast) { setShown(s.toast); setOut(false); return; }
    setOut(true);
    const t = setTimeout(() => { setShown(null); setOut(false); }, 220);
    return () => clearTimeout(t);
  }, [s.toast]);
  const t = s.toast ?? shown;
  if (!t) return null;
  // On the triage screen the buttons are at the bottom, so the message goes to the top instead of covering them.
  return (
    <div className={`toast-dock${route.name === 'triage' ? ' top' : ''}`} aria-live="polite">
      <div className={`toast${out && !s.toast ? ' out' : ''}`} key={t.id} role="status"><span>{t.text}</span>{t.undo && <button className="undo" onClick={() => { const u = t.undo!; u(); }}>Undo</button>}{t.fail && <button className="undo" onClick={() => { void copyText(healthReport(healthInput(c, s, Date.now()))).then((ok) => setCopied(ok ? t.id : null)); }}>{copied === t.id ? 'Copied' : 'Copy report'}</button>}</div>
    </div>
  );
}

const SETTINGS_PAGE: Record<string, string> = { alerts: 'Alerts', hours: 'Alert hours', appearance: 'Appearance', sorting: 'Tabs and rules', subscriptions: 'Subscriptions', gone: 'Where did my mail go', health: 'Health', privacy: 'Privacy and safety', snippets: 'Quick replies' };

/** The name of the screen a route shows, for a screen reader (nothing else tells it that the page changed). */
function screenName(r: Route, s: State): string {
  switch (r.name) {
    case 'inbox': return 'Inbox';
    case 'message': return 'Message';
    case 'folders': return 'Folders';
    case 'folder': return folderTitle(s, targetOfRoute(r));
    case 'search': return 'Search';
    case 'later': return 'Later';
    case 'triage': return 'Triage';
    case 'accounts': return 'Accounts';
    case 'compose': return r.mode === 'new' ? 'New message' : r.mode === 'draft' ? 'Draft' : r.mode === 'forward' ? 'Forward' : 'Reply';
    case 'settings': return r.page ? SETTINGS_PAGE[r.page] ?? 'Settings' : 'Settings';
  }
}

/** Says out loud (to a screen reader only) which screen was just opened. Not on the first one, and not when the same screen is shown again. */
function Announcer() {
  const route = useRoute();
  const s = useS();
  const name = screenName(route, s);
  const [text, setText] = useState('');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setText('');
    const t = setTimeout(() => setText(name), 80);
    return () => clearTimeout(t);
  }, [name]);
  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{text}</div>;
}

type Phase = { kind: 'run' } | { kind: 'connecting' } | { kind: 'failed'; message: string } | { kind: 'elsewhere'; email: string };

const useCtl = () => useContext(Ctx);

/** The mark while the saved mail is read. The page itself shows it first (post/index.html), so this one goes on from there instead of fading in again. */
function Opening() {
  const [since] = useState(() => Math.round(performance.now()));
  return <div className="launch" role="status" aria-label="Opening Post"><div className="mark" style={{ animationDelay: `${300 - since}ms` }}><Mark size={44} /></div></div>;
}

function Shell() {
  const s = useS();
  const route = useRoute();
  const wide = useWide();
  const [phase, setPhase] = useState<Phase>({ kind: 'run' });
  const [adding, setAdding] = useState<{ hint?: string } | null>(null);
  const ctl = useCtl();
  const handled = useRef(false);

  // The tab's title carries what is waiting in Primary (all mailboxes), like the number on the icon, so new mail shows from another tab.
  const waiting = s.ready && s.accounts.length ? mailCounts({ mail: s.mail, accountFilter: null, settings: s.settings }, Date.now()).byKind.person.unread : 0;
  useEffect(() => { document.title = waiting > 0 ? `(${waiting > 99 ? '99+' : waiting}) Post` : 'Post'; }, [waiting]);

  // Coming back from Microsoft's sign-in page: finish it. Works in whichever window Microsoft sent us to.
  useEffect(() => {
    if (!s.ready || handled.current) return;
    handled.current = true;
    const cb = readCallback();
    if (!cb) return;
    if ('error' in cb) { setPhase({ kind: 'failed', message: cb.error }); cleanUrl(); return; }
    setPhase({ kind: 'connecting' });
    ctl.finishSignIn(cb.code, cb.state)
      .then((r) => { cleanUrl(); setPhase(r.fromThisApp ? { kind: 'run' } : { kind: 'elsewhere', email: r.email }); })
      .catch((e) => { cleanUrl(); setPhase({ kind: 'failed', message: e instanceof Error ? e.message : 'Could not finish the sign-in' }); });
  }, [s.ready, ctl]);

  // "I have looked": opening or returning to Post clears the icon number, and mail is fetched at once, then every minute while it is open.
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void ctl.opened(); };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('online', on);
    window.addEventListener('offline', ctl.lostConnection);
    window.addEventListener('focus', on);
    const t = setInterval(() => { if (document.visibilityState === 'visible') void (s.signingIn ? ctl.collectSignIn() : ctl.sync()); }, s.signingIn ? 3000 : 60_000);
    // A push while Post is on screen: read the new mail now, and tell the server it was seen so the number does not creep up behind you.
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'push') void (e.data.looking ? ctl.opened() : ctl.sync()); };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('online', on); window.removeEventListener('offline', ctl.lostConnection); window.removeEventListener('focus', on); clearInterval(t); navigator.serviceWorker?.removeEventListener('message', onMsg); };
  }, [ctl, s.signingIn]);

  // Leaving: whatever still waits for its undo time, or to be sent, goes now, because a phone that has put Post in the background may not run
  // it again for hours. Closing always counts; going to the background counts on a device with a touch screen (phone, tablet), where it usually
  // means "gone". On a computer a hidden tab keeps running, so a message waiting for its undo time is not sent just because you looked at another tab.
  useEffect(() => {
    const leave = () => { void ctl.leaving(); };
    const hidden = () => { if (document.visibilityState === 'hidden' && typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches) leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', hidden); };
  }, [ctl]);

  if (!s.ready) return <Opening />;
  if (phase.kind === 'connecting') return <Connecting message="Setting up your account. The first read of your inbox takes a moment." />;
  if (phase.kind === 'failed') return <SignInFailed message={phase.message} onRetry={() => { setPhase({ kind: 'run' }); setAdding({}); }} />;
  if (phase.kind === 'elsewhere') return <SignedInElsewhere email={phase.email} />;
  if (adding) return <Login mode={adding.hint ? 'again' : s.accounts.length ? 'add' : 'first'} hint={adding.hint} onCancel={s.accounts.length ? () => setAdding(null) : undefined} />;
  if (!s.accounts.length) return s.signingIn ? <WaitingForMicrosoft onRetry={() => { ctl.cancelSignIn(); setAdding({}); }} /> : <Login mode="first" />;

  const startAdd = (hint?: string) => setAdding({ hint });
  if (wide) return <Desktop s={s} onAdd={startAdd} />;

  switch (route.name) {
    case 'message': return <Reader s={s} account={route.account} id={route.id} />;
    case 'search': return <Search s={s} q={route.q} />;
    case 'later': return <Later s={s} />;
    case 'triage': return <Triage s={s} />;
    case 'folders': return <FoldersScreen s={s} />;
    case 'folder': return <FolderList s={s} target={targetOfRoute(route)} key={folderKey(targetOfRoute(route))} />;
    // keyed: a draft opened after another one is a new editor, never the old one with the new draft's address
    case 'compose': return <Compose s={s} mode={route.mode} account={route.account} id={route.id} fill={route.mode === 'new' ? { to: route.to, cc: route.cc, subject: route.subject, body: route.body } : undefined} key={`${route.mode}|${route.account ?? ''}|${route.id ?? ''}|${route.to ?? ''}|${route.subject ?? ''}`} />;
    case 'settings': return <SettingsPage s={s} page={route.page} account={route.account} />;
    case 'accounts': return <><Inbox s={s} /><AccountsSheet s={s} onAdd={startAdd} onClose={() => go({ name: 'inbox' })} /></>;
    default: return <Inbox s={s} />;
  }
}

export function App({ controller }: { controller: Controller }) {
  return (
    <Ctx.Provider value={controller}>
      {/* the outer one catches a failure in the themed frame itself; the inner one (in Themed) keeps the colours */}
      <ErrorBoundary controller={controller} page><Themed controller={controller} /></ErrorBoundary>
    </Ctx.Provider>
  );
}

function Themed({ controller }: { controller: Controller }) {
  const s = useS();
  const dark = useDark(s.settings.theme);
  const vars = themeVars(s.settings, dark);
  useEffect(() => {
    const r = document.documentElement;
    for (const [k, v] of Object.entries(vars)) r.style.setProperty(k, v);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--bg']);
  }, [vars]);
  const wide = useWide();
  const lock = useLock(s.settings, s.ready);
  return (
    <div className={`post${dark ? ' dark' : ''}${wide ? ' wide' : ''}`} data-look={s.settings.look} style={vars as React.CSSProperties}>
      <ErrorBoundary controller={controller}>
        {lock.drawn && <div className="inside" inert={lock.locked}><Shell /><Toasts /><Announcer /></div>}
        {lock.locked && <LockScreen onUnlock={lock.unlock} />}
        {lock.covered && <div className="cover" aria-hidden="true"><Mark size={44} /></div>}
      </ErrorBoundary>
    </div>
  );
}
