import { mailCounts, type State } from '../core/controller.ts';
import { Icon } from './ui.tsx';
import { go, scopeOf, useNow } from './ctx.tsx';

/** Tapping the tab you are already on takes the list back to the top (the habit from every iPhone app). */
function toTop() {
  const el = document.querySelector('.pg > .scroll') as HTMLElement | null;
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  el?.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
}

type Tab = 'inbox' | 'folders' | 'search' | 'later';
const TABS: [Tab, string, string][] = [['inbox', 'inbox', 'Inbox'], ['folders', 'folder', 'Folders'], ['search', 'search', 'Search'], ['later', 'clock', 'Later']];

/** What floats at the bottom of every tab on a phone: the four tabs, and the button that writes a new message. */
export function Tabs({ at, s }: { at: Tab; s: State }) {
  const now = useNow();
  // The number is what is waiting in Primary: promotions and receipts have their own tabs and do not count against you here.
  const unread = mailCounts({ mail: s.mail, accountFilter: null, settings: s.settings }, now).byKind.person.unread;
  const open = (t: Tab) => { if (t === 'search') go({ name: 'search', q: '' }); else if (t === at) toTop(); else go({ name: t }); };
  return (
    <>
      <nav className="tabs" aria-label="Main">
        {TABS.map(([t, icon, name]) => (
          <button key={t} className={`tab${at === t ? ' on' : ''}`} aria-current={at === t ? 'page' : undefined} onClick={() => open(t)}><Icon n={icon} />{name}{t === 'inbox' && unread > 0 && <span className="bdg">{unread > 99 ? '99+' : unread}</span>}</button>
        ))}
      </nav>
      <button className="fab" aria-label="New message" onClick={() => go({ name: 'compose', mode: 'new' })}><Icon n="edit" size={26} /></button>
    </>
  );
}

/** The round button at the top right of every tab: accounts and settings. */
export const MeButton = ({ s }: { s: State }) => <button className="btn me" aria-label="Accounts and settings" onClick={() => go({ name: 'accounts' })}>{(s.accounts[0]?.label ?? 'P')[0].toUpperCase()}</button>;

/** The top of a tab with nothing of its own up there: its name, whose mail it shows (`every`: always all of it), and the way to accounts and settings (which a computer has in its sidebar). */
export function TabHead({ title, s, pane = false, every = false }: { title: string; s: State; pane?: boolean; every?: boolean }) {
  return (
    <header className="hd">
      <div className="hd-ttl"><h1 className="h1">{title}</h1><p className="sync"><b>{scopeOf(every ? { ...s, accountFilter: null } : s)}</b></p></div>
      {!pane && <div className="r"><MeButton s={s} /></div>}
    </header>
  );
}
