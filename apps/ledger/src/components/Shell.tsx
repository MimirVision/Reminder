import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Building2, CalendarCheck, CalendarDays, ClipboardCheck, Home, ListChecks, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Plus, Repeat, Search,
  Settings, X, type LucideIcon,
} from 'lucide-react';
import { isOpen } from '../lib/types';
import { isoWeek } from '../lib/dates';
import { formatDayShort } from '../lib/format';
import { PHONE, useMedia, WIDE } from '../lib/media';
import { useStore } from '../data/store';
import { Link, useRoute } from '../router';
import { ClientAvatar } from '../ui/avatar';
import { Button, IconButton, Kbd } from '../ui/button';
import { cn } from '../ui/cn';
import { Logo } from '../ui/logo';
import { Tip } from '../ui/tooltip';
import { useUI } from './ui-state';

interface NavItem { to: string; label: string; short?: string; icon: LucideIcon }
/** The day's work first, then what it is about. */
const NAV: NavItem[][] = [
  [
    { to: '/', label: 'Home', icon: Home },
    { to: '/tasks', label: 'My Tasks', short: 'Tasks', icon: ListChecks },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    { to: '/review', label: 'Weekly review', icon: ClipboardCheck },
  ],
  [
    { to: '/clients', label: 'Clients', icon: Building2 },
    { to: '/recurring', label: 'Recurring Work', icon: Repeat },
    { to: '/year-end', label: 'Årsoppgjør', icon: CalendarCheck },
  ],
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = isMac ? '⌘' : 'Ctrl';

const isActive = (path: string, to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));

/** What the navigation counts: overdue tasks, and meetings still to come today (by end time). */
function useCounts() {
  const { snap, today } = useStore();
  const overdue = useMemo(() => snap.occurrences.filter((o) => isOpen(o.status) && o.dueDate < today), [snap.occurrences, today]);
  const now = new Date().toTimeString().slice(0, 5);
  return { overdue, meetingsLeft: snap.meetings.filter((m) => m.date === today && m.end > now).length };
}

function Count({ n, late, label, corner }: { n: number; late?: boolean; label: string; corner?: boolean }) {
  if (n <= 0) return null;
  return (
    <span aria-label={label} className={cn('num text-caption font-medium', late ? 'text-[#ff8a7a]' : 'text-side-ink-3',
      corner && 'absolute top-0 right-0.5 rounded-full bg-side px-1 text-micro leading-4')}>{n}</span>
  );
}

function Sidebar({ onNavigate, collapsed = false, onToggle }: { onNavigate?: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const { path } = useRoute();
  const { repo, snap, clientById } = useStore();
  const { overdue, meetingsLeft } = useCounts();
  const pinned = (snap.workspace.settings.pinnedClients ?? []).map((id) => clientById.get(id)).filter((c): c is NonNullable<typeof c> => !!c && c.status === 'active');
  const item = (to: string, label: string, icon: (on: boolean) => ReactNode, badge?: ReactNode) => {
    const on = isActive(path, to);
    const link = (
      <Link to={to} onClick={onNavigate} aria-label={collapsed ? label : undefined} aria-current={on ? 'page' : undefined}
        className={cn('group relative flex h-[34px] items-center gap-2.5 rounded-lg text-body transition-colors focus-visible:outline-side-accent',
          collapsed ? 'justify-center px-0' : 'px-2.5',
          on ? 'bg-side-active font-medium text-side-ink' : 'text-side-ink-2 hover:bg-side-hover hover:text-side-ink')}>
        {icon(on)}
        {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
        {badge}
      </Link>
    );
    return collapsed ? <Tip key={to} label={label} side="right">{link}</Tip> : <div key={to}>{link}</div>;
  };
  const page = (Icon: LucideIcon) => (on: boolean) => <Icon className={cn('size-4 shrink-0 transition-colors', on ? 'text-side-accent' : 'text-side-ink-3 group-hover:text-side-ink-2')} strokeWidth={1.9} />;
  return (
    <nav aria-label="Main" className={cn('flex h-full flex-col border-r border-white/[0.06] bg-side pt-4 pb-3 text-side-ink-2 transition-[width] duration-200 ease-out-soft', collapsed ? 'w-[60px] px-2' : 'w-[240px] px-3')}>
      <div className={cn('mb-4 flex h-9 shrink-0 items-center gap-2.5', collapsed ? 'justify-center' : 'px-1.5')}>
        <Logo inverted />
        {!collapsed && (
          <div className="min-w-0">
            <div className="text-title leading-tight font-semibold text-side-ink">Ledger</div>
            <div className="truncate text-caption leading-tight text-side-ink-3">{snap.workspace.name || 'Workspace'}</div>
          </div>
        )}
      </div>
      {NAV.map((group, i) => (
        <div key={i} className={cn('flex shrink-0 flex-col gap-0.5', i > 0 && (collapsed ? 'mt-2.5 border-t border-white/[0.08] pt-2.5' : 'mt-4'))}>
          {group.map((n) => item(n.to, n.label, page(n.icon),
            n.to === '/tasks' ? <Count n={overdue.length} late label={`${overdue.length} overdue`} corner={collapsed} />
              : n.to === '/calendar' ? <Count n={meetingsLeft} label={`${meetingsLeft} meeting${meetingsLeft === 1 ? '' : 's'} left today`} corner={collapsed} /> : undefined))}
        </div>
      ))}
      {pinned.length > 0 && (
        <div className={cn('flex min-h-0 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]', collapsed ? 'mt-2.5 border-t border-white/[0.08] pt-2.5' : 'mt-5')}>
          {!collapsed && <div className="px-2.5 pb-1 text-caption font-medium text-side-ink-3">Pinned clients</div>}
          {pinned.map((c) => {
            const late = overdue.filter((o) => o.clientId === c.id).length;
            return item(`/clients/${c.id}`, c.name, () => <ClientAvatar id={c.id} name={c.name} size="xs" onDark />, <Count n={late} late label={`${late} overdue`} corner={collapsed} />);
          })}
        </div>
      )}
      <div className="mt-auto flex shrink-0 flex-col gap-2 pt-3">
        {repo.mode === 'demo' && !collapsed && (
          <p className="rounded-lg bg-white/[0.05] px-2.5 py-2 text-caption leading-snug text-side-ink-3">
            <span className="font-medium text-side-ink-2">Demo mode.</span> Fictional data, kept in this browser only.
          </p>
        )}
        <div className={cn('flex gap-1', collapsed && 'flex-col')}>
          <div className="min-w-0 flex-1">{item('/settings', 'Settings', page(Settings))}</div>
          {onToggle && (
            <Tip label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} side={collapsed ? 'right' : 'top'}>
              <button onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className={cn('flex h-[34px] shrink-0 items-center justify-center rounded-lg text-side-ink-3 transition-colors hover:bg-side-hover hover:text-side-ink focus-visible:outline-side-accent', collapsed ? 'w-full' : 'w-[34px]')}>
                {collapsed ? <PanelLeftOpen className="size-4" strokeWidth={1.9} /> : <PanelLeftClose className="size-4" strokeWidth={1.9} />}
              </button>
            </Tip>
          )}
        </div>
      </div>
    </nav>
  );
}

/** On a phone the main places sit at the bottom, under the thumb, with New task in the middle; the rest is under Menu. */
function PhoneBar({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const { path } = useRoute();
  const ui = useUI();
  const { overdue } = useCounts();
  const cell = 'flex h-full flex-col items-center justify-center gap-0.5 rounded-lg text-micro font-medium transition-colors active:bg-ink/[0.05]';
  const link = ({ to, label, short, icon: Icon }: NavItem) => {
    const on = isActive(path, to);
    return (
      <Link key={to} to={to} aria-current={on ? 'page' : undefined} className={cn(cell, 'relative', on ? 'text-accent' : 'text-ink-3')}>
        <Icon className="size-5" strokeWidth={on ? 2.1 : 1.8} />
        {short ?? label}
        {to === '/tasks' && overdue.length > 0 && <span aria-label={`${overdue.length} overdue`} className="num absolute top-1 left-[calc(50%+5px)] h-4 min-w-4 rounded-full bg-danger-strong px-1 text-center text-[9.5px] leading-4 font-semibold text-white">{overdue.length}</span>}
      </Link>
    );
  };
  const [[home, tasks, calendar]] = NAV;
  const elsewhere = !['/', '/tasks', '/calendar'].some((to) => isActive(path, to));
  return (
    <nav aria-label="Tab bar" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/[0.97] backdrop-blur-md print:hidden">
      <div className="mx-auto grid h-14 max-w-md grid-cols-5 items-center gap-1 px-2 py-1">
        {link(home)}
        {link(tasks)}
        <button aria-label="New task" onClick={() => ui.openNewTask()} className="mx-auto flex size-10 items-center justify-center rounded-xl bg-accent text-on-accent shadow-fill transition-[background-color,scale] active:scale-95"><Plus className="size-5" /></button>
        {link(calendar)}
        <button onClick={onMenu} aria-expanded={menuOpen} className={cn(cell, elsewhere ? 'text-accent' : 'text-ink-3')}><MenuIcon className="size-5" strokeWidth={elsewhere ? 2.1 : 1.8} />Menu</button>
      </div>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('ledger-sidebar') === 'collapsed'; } catch { return false; } });
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem('ledger-sidebar', c ? 'open' : 'collapsed'); } catch { /* ignore */ } return !c; });
  const phone = useMedia(PHONE), wide = useMedia(WIDE);
  const { path } = useRoute();
  useEffect(() => setDrawer(false), [path, phone]);
  // The phone menu closes with Escape, like every other panel, and takes the focus while it is open.
  const drawerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!drawer) return;
    const back = document.activeElement as HTMLElement | null;
    drawerRef.current?.querySelector<HTMLElement>('a[aria-current="page"], a')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setDrawer(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); back?.focus?.(); };
  }, [drawer]);
  return (
    <div className="flex min-h-full">
      <a href="#main" className="sr-only z-50 rounded bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      {/* A tablet or a small window gets the narrow rail, a computer the full sidebar (or the rail, when it is collapsed). */}
      {!phone && <div className="sticky top-0 h-screen shrink-0 print:hidden"><Sidebar collapsed={!wide || collapsed} onToggle={wide ? toggle : undefined} /></div>}
      <div className={cn('flex min-w-0 flex-1 flex-col', phone && 'pb-14 print:pb-0')}>{children}</div>
      {phone && <PhoneBar onMenu={() => setDrawer(true)} menuOpen={drawer} />}
      {phone && drawer && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 animate-fade-in bg-scrim" onClick={() => setDrawer(false)} />
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 right-0 animate-slide-in shadow-panel">
            <Sidebar onNavigate={() => setDrawer(false)} />
            <button aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute top-[18px] right-3 flex size-8 items-center justify-center rounded-lg text-side-ink-3 hover:bg-side-hover hover:text-side-ink"><X className="size-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}

const BAR = 52;

/** Whether the page has scrolled, and whether its own heading has gone up behind the bar. */
function useScrolled(title: string) {
  const [at, setAt] = useState({ scrolled: false, past: false });
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const h = document.querySelector('main [data-title]') ?? document.querySelector('main h1');
      const now = { scrolled: window.scrollY > 6, past: !!h && h.getBoundingClientRect().bottom < BAR };
      setAt((was) => (was.scrolled === now.scrolled && was.past === now.past ? was : now));
    };
    const soon = () => { frame ||= requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', soon); window.removeEventListener('resize', soon); };
  }, [title]);
  return at;
}

/**
 * A page: a slim sticky bar (where you are, search, New task) and the content, which opens with a large title row. The
 * bar shows the date and week while that title is in view, and the title once it has scrolled away.
 * Pages with their own hero (Home, a client) pass `hideTitle` and render their own h1.
 */
export function Page({ title, barTitle, crumb, rest, docTitle, subtitle, actions, barActions, titleExtra, hideTitle, wide, narrow, children }: {
  title: string; crumb?: ReactNode;
  /** What the bar says once the title has scrolled away, when that isn't the page's name (the calendar's month). */
  barTitle?: ReactNode;
  /** What the bar says before the page is scrolled, instead of the date and week. */
  rest?: ReactNode;
  /** Page-level controls in the top bar, before search. */
  barActions?: ReactNode; docTitle?: string; subtitle?: ReactNode; actions?: ReactNode; titleExtra?: ReactNode; hideTitle?: boolean;
  /**
   * How far the page grows on big screens. Lists and the calendar grow with the screen (up to 2400px); Home (`wide`)
   * grows furthest, to about two thirds of an ultrawide monitor; forms (`narrow`, Settings) stay at 1400px. Never edge to edge.
   */
  wide?: boolean; narrow?: boolean; children: ReactNode;
}) {
  const ui = useUI();
  // The tab shows how much is overdue, so a pinned tab says when something needs attention.
  const { snap, today } = useStore();
  const overdue = useMemo(() => snap.occurrences.filter((o) => isOpen(o.status) && o.dueDate < today).length, [snap.occurrences, today]);
  useEffect(() => { document.title = `${overdue ? `(${overdue}) ` : ''}${docTitle ?? title} · Ledger`; }, [title, docTitle, overdue]);
  const { scrolled, past } = useScrolled(title);
  // The bar's contents line up with the page's: on a very wide screen, Search and New task sit at the content's edge.
  const width = cn('mx-auto w-full px-4 md:px-8 max-w-[1400px]',
    wide ? 'min-[2200px]:max-w-[1800px] min-[3000px]:max-w-[2560px] min-[3800px]:max-w-[3360px]'
      : !narrow && 'min-[1900px]:max-w-[1640px] min-[2600px]:max-w-[2000px] min-[3400px]:max-w-[2400px]');
  const swap = 'absolute inset-0 flex items-center transition-[opacity,translate] duration-150 ease-out-soft';
  return (
    <>
      <header className={cn('sticky top-0 z-30 h-[52px] shrink-0 border-b bg-canvas/85 backdrop-blur-md transition-colors print:hidden', scrolled ? 'border-line' : 'border-transparent')}>
        <div className={cn(width, 'flex h-full items-center gap-2.5')}>
          {crumb ? <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-body text-ink-3">{crumb}</nav> : (
            <div className="relative h-full min-w-0 flex-1 text-body">
              <span className={cn(swap, 'text-ink-3', past && '-translate-y-1 opacity-0')}><span className="num truncate">{rest === undefined ? `${formatDayShort(today)} · Week ${isoWeek(today).week}` : rest}</span></span>
              <span aria-hidden className={cn(swap, 'font-semibold text-ink', !past && 'translate-y-1 opacity-0')}><span className="truncate">{barTitle ?? title}</span></span>
            </div>
          )}
          {barActions}
          <button onClick={() => ui.setPalette(true)}
            className="hidden h-8 w-60 items-center gap-2 rounded-md border border-line-strong bg-surface px-2.5 text-small text-ink-3 shadow-soft transition-colors hover:border-control hover:text-ink-2 md:flex max-lg:w-48">
            <Search className="size-3.5" />
            <span className="flex-1 text-left">Search or jump to…</span>
            <span className="flex gap-0.5 max-lg:hidden"><Kbd>{MOD}</Kbd><Kbd>K</Kbd></span>
          </button>
          <IconButton label="Search" className="md:hidden" onClick={() => ui.setPalette(true)}><Search /></IconButton>
          <Button variant="primary" onClick={() => ui.openNewTask()} aria-keyshortcuts="n" title="New task" keys="N" className="max-md:hidden"><Plus /> New task</Button>
        </div>
      </header>
      <main id="main" className={cn(width, 'flex-1 animate-rise-in pt-5 pb-10 md:pt-6')}>
        {!hideTitle && (
          <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-3', subtitle ? 'mb-1' : 'mb-5')}>
            <h1 className="text-display font-semibold">{title}</h1>
            {titleExtra}
            {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
          </div>
        )}
        {subtitle && <div className="mb-5 text-body text-ink-2">{subtitle}</div>}
        {children}
      </main>
    </>
  );
}
