// Keyboard navigation in the style of Linear and ClickUp: G then a letter jumps to a screen, and ? lists every shortcut.
import { useEffect, useRef, useState } from 'react';
import { useRoute } from '../router';
import { Kbd } from '../ui/button';
import { Dialog } from '../ui/overlay';
import { MOD } from './Shell';
import { useUI } from './ui-state';
import { useStore } from '../data/store';

const GO: Record<string, { to: string; label: string }> = {
  h: { to: '/', label: 'Home' }, t: { to: '/tasks', label: 'My Tasks' }, c: { to: '/calendar', label: 'Calendar' },
  w: { to: '/review', label: 'Weekly review' }, l: { to: '/clients', label: 'Clients' }, r: { to: '/recurring', label: 'Recurring Work' }, y: { to: '/year-end', label: 'Årsoppgjør' },
  s: { to: '/settings', label: 'Settings' },
};

const SECTIONS: { title: string; rows: [string, string[]][] }[] = [
  { title: 'Anywhere', rows: [
    ['Search, jump or create', [MOD, 'K']], ['New task', ['N']], ['New meeting', ['M']], ['This list', ['?']],
  ] },
  { title: 'In a task list', rows: [
    ['Move between tasks', ['↑', '↓', 'or', 'J', 'K']], ['Open the task', ['Enter']], ['Done, or reopen', ['D']], ['Waiting for client', ['W']],
    ['Move to tomorrow', ['T']], ['Select (with Shift, a range)', ['X']], ['Search the list', ['/']],
  ] },
  { title: 'Go to', rows: Object.entries(GO).map(([k, v]) => [v.label, ['G', k.toUpperCase()]] as [string, string[]]) },
  { title: 'While customizing Home', rows: [
    ['Move the widget', ['←', '→', '↑', '↓']], ['Resize it', ['Shift', '←', '→', '↑', '↓']], ['Remove it', ['Delete']],
  ] },
];

export function Shortcuts() {
  const { navigate } = useRoute();
  const ui = useUI();
  const { repo } = useStore();
  const [open, setOpen] = useState(false);
  const pendingG = useRef(0);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]') && !(e.target as HTMLElement).closest('[data-state=closed]')) || document.querySelector('[role=dialog]:not([data-state=closed])')) return;
      const k = e.key.toLowerCase();
      if (e.key === '?') { e.preventDefault(); setOpen(true); return; }
      const afterG = pendingG.current > 0 && Date.now() - pendingG.current < 1200;
      if (k === 'm' && !afterG && repo.meetings) { e.preventDefault(); ui.openMeeting({ mode: 'new' }); return; }
      // Captured before the lists see it, so G then T jumps to My Tasks instead of moving the focused task to tomorrow.
      if (afterG && GO[k]) { e.preventDefault(); e.stopPropagation(); pendingG.current = 0; navigate(GO[k].to); return; }
      pendingG.current = k === 'g' ? Date.now() : 0;
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [navigate, ui, repo]);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Keyboard shortcuts" width="max-w-2xl">
      {/* Two columns that each fill from the top, so a short section never leaves a hole beside a long one. */}
      <div className="gap-x-10 sm:columns-2">
        {[SECTIONS[0], SECTIONS[2], SECTIONS[1], SECTIONS[3]].map((s) => (
          <section key={s.title} className="mb-6 break-inside-avoid last:mb-0">
            <h3 className="border-b border-line pb-2 text-small font-semibold">{s.title}</h3>
            <dl className="divide-y divide-line/70">
              {s.rows.map(([label, keys]) => (
                <div key={label} className="flex h-8 items-center justify-between gap-3 text-small">
                  <dt className="truncate text-ink-2">{label}</dt>
                  <dd className="flex shrink-0 items-center gap-1">{keys.map((k) => (k === 'or' ? <span key={k} className="px-0.5 text-caption text-ink-3">or</span> : <Kbd key={k} className="pointer-coarse:!inline-flex">{k}</Kbd>))}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
