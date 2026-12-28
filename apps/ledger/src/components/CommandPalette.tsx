import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dialog as D } from 'radix-ui';
import { Building2, CalendarCheck, CalendarDays, CalendarPlus, ClipboardCheck, Home, ListChecks, ListPlus, Plus, Repeat, Search, SearchX, Settings, Upload, Zap, type LucideIcon } from 'lucide-react';
import { useStore } from '../data/store';
import { formatDue } from '../lib/format';
import { parseQuickAdd } from '../lib/quickadd';
import { recents } from '../lib/recents';
import { isOpen, type Client, type Occurrence, type Schedule } from '../lib/types';
import { useRoute } from '../router';
import { ClientAvatar } from '../ui/avatar';
import { StatusIcon } from '../ui/badges';
import { Kbd } from '../ui/button';
import { cn } from '../ui/cn';
import { useReturnFocus } from '../ui/focus';
import { EmptyState } from '../ui/states';
import { fromLines } from './Checklist';
import { useUI } from './ui-state';

interface Item {
  id: string; label: string; hint?: string; icon?: LucideIcon; group: string; run: () => void;
  /** Instead of an icon: the client's initials, the task's status. */
  mark?: ReactNode;
  /** Only shown when it is searched for, so the list starts short. */
  deep?: boolean;
}

/** How many of the last opened tasks, clients and schedules are offered. */
const RECENT = 5;

/** The words that matched, a little stronger, so it is clear why a line is here. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((t, i) => (i % 2 ? <b key={i} className="font-semibold text-ink">{t}</b> : t));
}

/** Ctrl/⌘ K: jump to any screen, client, schedule or task, or start something new. */
export function CommandPalette() {
  const ui = useUI();
  const { navigate, path } = useRoute();
  const { snap, clientById, scheduleById, today, run, repo } = useStore();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      // A field in a dialog that is closing (its exit animation) still has focus for a moment: that isn't typing.
      const t = e.target as HTMLElement;
      const typing = t.closest('input,textarea,select,[contenteditable]') && !t.closest('[data-state=closed]');
      // Not on top of another dialog: finish or close that first.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('[role=dialog]:not([data-state=closed])')) ui.setPalette(true); }
      else if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === 'n' && !document.querySelector('[role=dialog]:not([data-state=closed])')) { e.preventDefault(); ui.openNewTask(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [ui]);
  useEffect(() => { if (ui.palette) { setQ(''); setActive(0); } }, [ui.palette]);
  // Keep the highlighted item in view while arrowing through a long list.
  useEffect(() => { document.getElementById(`pal-${items[active]?.id}`)?.scrollIntoView({ block: 'nearest' }); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = useMemo(() => q.trim().toLowerCase().split(/\s+/).filter(Boolean), [q]);
  const items = useMemo<Item[]>(() => {
    if (!ui.palette) return [];
    const go = (to: string) => () => navigate(to);
    const asClient = (c: Client, group: string): Item => ({ id: `${group}-${c.id}`, label: c.name, hint: c.reference ?? undefined, mark: <ClientAvatar id={c.id} name={c.name} size="xs" />, group, run: go(`/clients/${c.id}`) });
    const asSchedule = (s: Schedule, group: string): Item => ({ id: `${group}-${s.id}`, label: s.title, hint: clientById.get(s.clientId)?.name, icon: Repeat, group, run: () => ui.openSchedule({ mode: 'edit', id: s.id }) });
    const asTask = (o: Occurrence, group: string): Item => ({
      id: `${group}-${o.id}`, label: o.title, hint: `${clientById.get(o.clientId)?.name ?? ''} · ${formatDue(o.dueDate, today)}${isOpen(o.status) ? '' : ' · closed'}`,
      mark: <StatusIcon status={o.status} className="size-4" />, group, run: () => ui.openTask(o.id),
    });
    const base: Item[] = [
      { id: 'new-task', label: 'New task', icon: Plus, group: 'Actions', run: () => ui.openNewTask() },
      ...(repo.meetings ? [{ id: 'new-meeting', label: 'New meeting', icon: CalendarPlus, group: 'Actions', run: () => ui.openMeeting({ mode: 'new' }) }] : []),
      { id: 'new-multi', label: 'New task for several clients…', icon: ListPlus, group: 'Actions', run: () => ui.openNewTask({ multi: true }) },
      { id: 'new-schedule', label: 'New recurring schedule', icon: Repeat, group: 'Actions', run: () => ui.openSchedule({ mode: 'new' }) },
      { id: 'import', label: 'Import tasks from Excel…', icon: Upload, group: 'Actions', run: () => ui.openImport() },
      { id: 'catch-up', label: 'Catch up on overdue work', hint: 'One task at a time', icon: Zap, group: 'Actions', run: () => ui.setCatchUp(true) },
      { id: 'home', label: 'Home', icon: Home, group: 'Go to', run: go('/') },
      { id: 'tasks', label: 'My Tasks', icon: ListChecks, group: 'Go to', run: go('/tasks') },
      { id: 'overdue', label: 'Overdue tasks', icon: ListChecks, group: 'Go to', run: go('/tasks?view=overdue') },
      ...(snap.workspace.settings.savedViews ?? []).map((v) => ({ id: `view-${v.id}`, label: v.name, icon: ListChecks, group: 'Go to', hint: 'Saved view', run: go(`/tasks?${v.query}`) })),
      { id: 'waiting', label: 'Waiting for client', icon: ListChecks, group: 'Go to', run: go('/tasks?view=waiting') },
      { id: 'calendar', label: 'Calendar', icon: CalendarDays, group: 'Go to', run: go('/calendar') },
      { id: 'clients', label: 'Clients', icon: Building2, group: 'Go to', run: go('/clients') },
      { id: 'review', label: 'Weekly review', hint: 'Done, slipped, next week', icon: ClipboardCheck, group: 'Go to', run: go('/review') },
      { id: 'recurring', label: 'Recurring Work', icon: Repeat, group: 'Go to', run: go('/recurring') },
      { id: 'year-end', label: 'Årsoppgjør', hint: 'Year-end season', icon: CalendarCheck, group: 'Go to', run: go('/year-end') },
      { id: 'year-end-clients', deep: true, label: 'Year-end clients', hint: 'Every client against every step', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=clients') },
      { id: 'year-end-deadlines', deep: true, label: 'Year-end deadlines', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=deadlines') },
      { id: 'year-end-board', deep: true, label: 'Year-end step board', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=board') },
      { id: 'year-end-plan', deep: true, label: 'Year-end timeline', hint: 'Season plan', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=plan') },
      { id: 'year-end-charts', deep: true, label: 'Year-end risk and capacity', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=charts') },
      { id: 'year-end-wall', deep: true, label: 'Year-end wall screen', hint: 'Full screen, for a second monitor', icon: CalendarCheck, group: 'Go to', run: go('/year-end/wall') },
      { id: 'year-end-docs', deep: true, label: 'Year-end documents', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=documents') },
      { id: 'year-end-checklist', deep: true, label: 'Year-end checklist', hint: 'Every client by phase', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=checklist') },
      { id: 'year-end-notes', deep: true, label: 'Year-end notes', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=notes') },
      { id: 'year-end-insights', deep: true, label: 'Year-end insights', hint: 'Against last season', icon: CalendarCheck, group: 'Go to', run: go('/year-end?tab=insights') },
      { id: 'settings', label: 'Settings', icon: Settings, group: 'Go to', run: go('/settings') },
    ];
    if (!words.length) {
      // Where you were last, then what you can start and where you can go.
      const byTask = new Map(snap.occurrences.map((o) => [o.id, o]));
      const last = recents().filter((r) => !(r.kind === 'client' && path === `/clients/${r.id}`)).flatMap((r) => {
        if (r.kind === 'client') { const c = clientById.get(r.id); return c ? [asClient(c, 'Recent')] : []; }
        if (r.kind === 'schedule') { const x = scheduleById.get(r.id); return x ? [asSchedule(x, 'Recent')] : []; }
        const o = byTask.get(r.id); return o ? [asTask(o, 'Recent')] : [];
      }).slice(0, RECENT);
      return [...last, ...base.filter((i) => !i.deep)];
    }
    // Typing a task straight into search: offer to create it (with the quick-add shorthand).
    const draft = parseQuickAdd(q, snap.clients, today);
    const create: Item[] = draft.title && draft.clientId ? [{
      id: 'create', label: `Create “${draft.title}”`, icon: Plus, group: 'Create',
      hint: `${clientById.get(draft.clientId)?.name} · ${formatDue(draft.due ?? today, today)}`,
      run: () => void run((r) => r.createOccurrence({
        clientId: draft.clientId!, scheduleId: null, title: draft.title, description: '', taskType: 'follow_up', periodKey: null, periodStart: null,
        periodEnd: null, dueDate: draft.due ?? today, scheduledDueDate: null, status: 'todo', priority: draft.priority ?? 'normal', tags: draft.tags,
        checklist: fromLines(snap.workspace.settings.checklistTemplates?.follow_up),
      }), { success: 'Task created' }),
    }] : [{ id: 'create', label: `New task “${draft.title || q.trim()}”…`, icon: Plus, group: 'Create', hint: 'add @client to create it right away', run: () => ui.openNewTask({ title: q.trim() }) }];
    const hit = (t: string) => words.every((w) => t.toLowerCase().includes(w));
    const out = base.filter((i) => hit(`${i.label} ${i.hint ?? ''}`));
    for (const c of snap.clients) if (hit(`${c.name} ${c.reference ?? ''}`)) out.push(asClient(c, 'Clients'));
    for (const sc of snap.schedules) if (hit(`${sc.title} ${clientById.get(sc.clientId)?.name ?? ''}`)) out.push(asSchedule(sc, 'Schedules'));
    const tasks = snap.occurrences.filter((o) => hit(`${o.title} ${clientById.get(o.clientId)?.name ?? ''} ${o.tags.join(' ')}`))
      .sort((a, b) => Number(isOpen(b.status)) - Number(isOpen(a.status)) || a.dueDate.localeCompare(b.dueDate)).slice(0, 30);
    for (const o of tasks) out.push(asTask(o, 'Tasks'));
    return [...out.slice(0, 59), ...create];
  }, [q, words, snap, clientById, scheduleById, today, navigate, path, ui, run, repo]);

  const giveBack = useReturnFocus(ui.palette);
  const pick = (i: Item | undefined) => { if (!i) return; ui.setPalette(false); i.run(); };
  const groups = [...new Set(items.map((i) => i.group))].map((name) => ({ name, items: items.flatMap((i, n) => (i.group === name ? [{ i, n }] : [])) }));

  return (
    <D.Root open={ui.palette} onOpenChange={ui.setPalette}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-scrim data-[state=closed]:animate-fade-out" />
        <D.Content onCloseAutoFocus={giveBack} className="fixed top-3 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[620px] -translate-x-1/2 animate-pop-in flex-col overflow-hidden rounded-2xl bg-surface shadow-dialog focus:outline-none data-[state=closed]:animate-pop-out sm:top-[12vh] sm:max-h-[min(70vh,560px)]">
          <D.Title className="sr-only">Search or jump to</D.Title>
          <D.Description className="sr-only">Type to search clients, schedules and tasks. Use the arrow keys and Enter.</D.Description>
          <div className="flex shrink-0 items-center gap-3 border-b border-line px-[18px]">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }}
              placeholder="Search clients, schedules and tasks"
              aria-label="Search" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[active] ? `pal-${items[active].id}` : undefined}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
                else if (e.key === 'Enter') { e.preventDefault(); pick(items[active]); }
              }}
              className="h-13 min-w-0 flex-1 bg-transparent text-title placeholder:text-ink-3 focus:outline-none"
            />
          </div>
          {!items.length && <EmptyState compact icon={SearchX} title={`Nothing found for “${q}”`} body="Try a client’s name, a task or a page." />}
          <div id="palette-list" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {groups.map((g) => (
              <div key={g.name} role="group" aria-label={g.name}>
                <div aria-hidden className="sticky top-0 z-[1] bg-surface px-2.5 pt-3 pb-1.5 text-caption font-medium text-ink-3">{g.name}</div>
                {g.items.map(({ i, n }) => (
                  <div key={i.id} id={`pal-${i.id}`} role="option" aria-selected={n === active} onMouseMove={() => setActive(n)} onClick={() => pick(i)}
                    className={cn('flex min-h-9 cursor-default scroll-mt-9 items-center gap-3 rounded-lg px-2.5 text-body text-ink max-sm:min-h-11', n === active && 'bg-hover')}>
                    <span className="flex w-[18px] shrink-0 justify-center text-ink-3">{i.mark ?? (i.icon && <i.icon className="size-4" />)}</span>
                    <span className="flex min-w-0 flex-1 items-center max-sm:flex-col max-sm:items-start max-sm:py-1.5 max-sm:leading-snug">
                      <span className="max-w-full min-w-0 shrink truncate"><Marked text={i.label} words={words} /></span>
                      {i.hint && <span className="num max-w-full truncate text-small text-ink-3 sm:ml-auto sm:max-w-[55%] sm:shrink-[2] sm:pl-3">{i.hint}</span>}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div aria-hidden className="hidden shrink-0 items-center gap-4 border-t border-line bg-canvas/50 px-[18px] py-2 text-caption text-ink-3 md:pointer-fine:flex">
            <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> to move</span>
            <span className="flex items-center gap-1.5"><Kbd>↵</Kbd> to open</span>
            <span className="ml-auto flex items-center gap-1.5"><Kbd>Esc</Kbd> to close</span>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
