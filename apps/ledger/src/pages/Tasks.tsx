import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, BookmarkPlus, CalendarClock, Check, CheckCircle2, ChevronDown, Clock, FileSpreadsheet, ListChecks, MoreHorizontal, Pencil, Plus, Trash2, X, Zap } from 'lucide-react';
import { useTaskActions, type GroupBy } from '../components/TaskTable';
import { TaskBoard } from '../components/TaskBoard';
import { Field, Input, SearchInput, Segmented } from '../ui/field';
import { Tabs, type TabItem } from '../ui/tabs';
import { Card } from '../ui/card';
import { ClientAvatar } from '../ui/avatar';
import { PriorityIcon, StatusIcon } from '../ui/badges';
import { useToast } from '../ui/toast';
import { DatePicker } from '../ui/datepicker';
import { formatDayShort } from '../lib/format';
import { addDays, localISODate, type ISODate } from '../lib/dates';
import type { Occurrence } from '../lib/types';
import { FilterMenu, filterChip } from '../components/FilterMenu';
import { Page } from '../components/Shell';
import { TaskTable } from '../components/TaskTable';
import { useUI } from '../components/ui-state';
import { useStore } from '../data/store';
import { applyFilter, BLANK_FILTER, filterToQuery, isFiltered, queryToFilter, SAVED_VIEWS, viewFilter, type DueFilter, type SortKey, type TaskFilter } from '../lib/filters';
import { PRIORITY_LABEL, STATUS_LABEL, TYPE_LABEL } from '../lib/labels';
import { PRIORITIES, TASK_STATUSES, TASK_TYPES } from '../lib/types';
import { useRoute } from '../router';
import { Button, Kbd } from '../ui/button';
import { Tip } from '../ui/tooltip';
import { cn } from '../ui/cn';
import { Dialog, Menu, MenuItem, MenuLabel, MenuRadio, MenuSeparator } from '../ui/overlay';
import { EmptyState } from '../ui/states';
import { byName } from '../lib/names';

const DUE_OPTIONS: { value: DueFilter; label: string }[] = [
  { value: 'any', label: 'Any date' }, { value: 'overdue', label: 'Overdue' }, { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' }, { value: 'next_14', label: 'Next 14 days' }, { value: 'later', label: 'Later' },
  { value: 'completed_30', label: 'Finished, last 30 days' },
];
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'due', label: 'Due date' }, { value: 'priority', label: 'Priority' }, { value: 'client', label: 'Client' }, { value: 'title', label: 'Title' }, { value: 'completed', label: 'Recently completed' },
];

const same = (a: TaskFilter, b: TaskFilter) => filterToQuery(a) === filterToQuery(b);

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: 'none', label: 'No grouping' }, { value: 'day', label: 'Date' }, { value: 'client', label: 'Client' }, { value: 'status', label: 'Status' },
];
// Grouped by date unless the person chose otherwise: Overdue, Today, Tomorrow, This week… matches how work is planned.
const readGroup = (): GroupBy => { try { return (localStorage.getItem('ledger-group') as GroupBy) || 'day'; } catch { return 'day'; } };

export function Tasks() {
  const { snap, today, clientById } = useStore();
  const ui = useUI();
  const { query, navigate } = useRoute();
  const initial = () => (query.get('view') ? viewFilter(query.get('view')!) : query.toString() ? queryToFilter(query) : viewFilter('open'));
  const [f, setF] = useState<TaskFilter>(initial);
  const searchRef = useRef<HTMLInputElement>(null);
  const [groupBy, setGroupByState] = useState<GroupBy>(readGroup);
  const [layout, setLayoutState] = useState<'list' | 'board'>(() => { try { return localStorage.getItem('ledger-layout') === 'board' ? 'board' : 'list'; } catch { return 'list'; } });
  const setLayout = (l: 'list' | 'board') => { setLayoutState(l); try { localStorage.setItem('ledger-layout', l); } catch { /* ignore */ } };
  const setGroupBy = (g: GroupBy) => { setGroupByState(g); try { localStorage.setItem('ledger-group', g); } catch { /* ignore */ } };
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const { run, saveSettings } = useStore();
  const toast = useToast();
  const [naming, setNaming] = useState<null | { id?: string; name: string }>(null);
  const saveView = () => {
    const name = naming?.name.trim().slice(0, 40);
    if (!naming || !name) return;
    const views = snap.workspace.settings.savedViews ?? [];
    if (views.length >= 12 && !naming.id) { toast.show('Up to 12 views of your own.', { tone: 'error' }); return; }
    const next = naming.id ? views.map((v) => (v.id === naming.id ? { ...v, name } : v)) : [...views, { id: crypto.randomUUID().slice(0, 8), name, query: filterToQuery(f) }];
    void saveSettings({ savedViews: next }).then((ok) => ok && toast.show(naming.id ? 'View renamed' : `Saved “${name}”`));
    setNaming(null);
  };
  const deleteView = (id: string) => {
    const views = snap.workspace.settings.savedViews ?? [];
    const gone = views.find((v) => v.id === id);
    void saveSettings({ savedViews: views.filter((v) => v.id !== id) }).then((ok) => ok && toast.show(`Deleted “${gone?.name}”`, {
      undo: () => void saveSettings({ savedViews: views }),
    }));
  };
  const actions = useTaskActions();

  // Follow links into this page (from the dashboard metrics, for example).
  const qs = query.toString();
  const lastWritten = useRef('');
  useEffect(() => { if (qs !== lastWritten.current) setF(initial()); }, [qs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the URL in step, so a reload or the back button returns to the same list.
  useEffect(() => {
    const view = SAVED_VIEWS.find((v) => same(viewFilter(v.id), f));
    const next = view ? `view=${view.id}` : filterToQuery(f);
    lastWritten.current = next;
    if (next !== qs) navigate(`/tasks${next ? `?${next}` : ''}`, { replace: true });
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === '/' && !document.querySelector('[role=dialog]:not([data-state=closed])') && !((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]') && !(e.target as HTMLElement).closest('[data-state=closed]'))) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const tasks = useMemo(() => applyFilter(snap.occurrences, f, today, clientById), [snap.occurrences, f, today, clientById]);
  // The board's last column: what these filters finished in the past week, when the list itself only holds open work.
  const finished = useMemo(() => (layout !== 'board' || !f.statuses.length || f.statuses.includes('done') ? [] : applyFilter(snap.occurrences, { ...f, statuses: ['done'], due: 'any', sort: 'completed' }, today, clientById)
    .filter((o) => o.completedAt && localISODate(new Date(o.completedAt)) > addDays(today, -7))), [layout, snap.occurrences, f, today, clientById]);
  const activeView = SAVED_VIEWS.find((v) => same(viewFilter(v.id), f));
  const mine = snap.workspace.settings.savedViews ?? [];
  const activeMine = activeView ? undefined : mine.find((v) => same(queryToFilter(new URLSearchParams(v.query)), f));
  // Selection follows the list: anything filtered away is no longer selected.
  useEffect(() => {
    setSelected((s) => { const ids = new Set(tasks.map((t) => t.id)); const n = new Set([...s].filter((id) => ids.has(id))); return n.size === s.size ? s : n; });
  }, [tasks]);
  const selection = {
    selected,
    toggle: (id: string, range: boolean) => setSelected((s) => {
      const n = new Set(s);
      if (range && anchor.current) {
        // The order on screen (grouping changes it), and only rows that are showing (not in folded groups).
        const ids = [...document.querySelectorAll<HTMLElement>('tbody tr[data-task]')].map((r) => r.dataset.task!);
        const [a, b] = [ids.indexOf(anchor.current), ids.indexOf(id)].sort((x, y) => x - y);
        if (a >= 0) { ids.slice(a, b + 1).forEach((x) => n.add(x)); return n; }
      }
      anchor.current = id;
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    }),
    toggleAll: (ids: string[]) => setSelected((s) => (ids.every((id) => s.has(id)) ? new Set() : new Set(ids))),
  };
  const picked = tasks.filter((t) => selected.has(t.id));
  // A change to several tasks at once can be undone from its message, like a change to one.
  const bulk = (label: string, patch: Partial<Occurrence>) => {
    const keys = Object.keys(patch) as (keyof Occurrence)[];
    const before = picked.map((t) => ({ id: t.id, was: Object.fromEntries(keys.map((k) => [k, t[k]])) as Partial<Occurrence> }));
    void run(async (r) => { for (const b of before) await r.updateOccurrence(b.id, patch); return before.length; }).then((n) => {
      setSelected(new Set());
      if (n) toast.show(`${n} task${n === 1 ? '' : 's'} ${label}`, { undo: () => void run(async (r) => { for (const b of before) await r.updateOccurrence(b.id, b.was); return true; }) });
    });
  };
  const bulkMove = (d: ISODate) => bulk(`moved to ${formatDayShort(d)}`, { dueDate: d });
  const patch = (p: Partial<TaskFilter>) => setF((x) => ({ ...x, ...p }));
  const clientOptions = useMemo(() => [...snap.clients].sort(byName)
    .map((c) => ({ value: c.id, label: c.name, icon: <ClientAvatar id={c.id} name={c.name} size="xs" />, hint: c.status === 'archived' ? 'Archived' : undefined })), [snap.clients]);
  const ownCounts = useMemo(() => Object.fromEntries((snap.workspace.settings.savedViews ?? []).map((v) => [v.id, applyFilter(snap.occurrences, queryToFilter(new URLSearchParams(v.query)), today, clientById).length])),
    [snap.occurrences, snap.workspace.settings.savedViews, today, clientById]);
  const viewCounts = useMemo(() => Object.fromEntries(SAVED_VIEWS.map((v) => [v.id, applyFilter(snap.occurrences, viewFilter(v.id), today, clientById).length])),
    [snap.occurrences, today, clientById]);

  const views: TabItem<string>[] = [
    ...SAVED_VIEWS.map((v) => ({ id: v.id, label: v.name, count: viewCounts[v.id], alert: v.id === 'overdue' })),
    ...mine.map((v, i) => ({ id: `my-${v.id}`, label: v.name, count: ownCounts[v.id], divide: i === 0 })),
  ];
  const openView = (id: string) => {
    const own = mine.find((v) => `my-${v.id}` === id);
    setF(own ? queryToFilter(new URLSearchParams(own.query)) : viewFilter(id));
  };
  const custom = !activeView && !activeMine && (isFiltered(f) || f.statuses.length > 0);
  // A filter that belongs to the open view is part of it, not something added on top, so it isn't marked.
  const ofView = !!activeView || !!activeMine;
  const bar = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition-colors hover:bg-white/10 focus-visible:outline-white';

  return (
    <Page title="My Tasks" actions={<>
      <Button variant="ghost" onClick={() => ui.openImport()} title="Import tasks from Excel or CSV" aria-label="Import tasks from Excel or CSV"><FileSpreadsheet /> <span className="hidden sm:inline">Import</span></Button>
      {viewCounts.overdue > 0 && <Button onClick={() => ui.setCatchUp(true)} title="Go through overdue work one task at a time"><Zap className="text-accent" /> <span className="hidden sm:inline">Catch up</span><span className="sr-only sm:hidden">Catch up on overdue work</span></Button>}
    </>} titleExtra={
      <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }]} />
    }>
      <Tabs label="Saved views" items={views} value={activeView?.id ?? (activeMine && `my-${activeMine.id}`)} onChange={openView} className="-mx-4 mb-4 px-4 md:-mx-8 md:px-8"
        trailing={custom ? (
          <button onClick={() => setNaming({ name: '' })} className="flex shrink-0 items-center gap-1.5 rounded-md text-body font-medium text-accent hover:text-accent-hover"><BookmarkPlus className="size-4" /> Save view</button>
        ) : activeMine && (
          <Menu align="end" label={`Options for ${activeMine.name}`} trigger={
            <button className="-ml-3 flex size-7 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink data-[state=open]:bg-ink/[0.06]"><MoreHorizontal className="size-4" /></button>
          }>
            <MenuItem onSelect={() => setNaming({ id: activeMine.id, name: activeMine.name })}><Pencil /> Rename view</MenuItem>
            <MenuItem danger onSelect={() => deleteView(activeMine.id)}><Trash2 /> Delete view</MenuItem>
          </Menu>
        )} />
      <Dialog open={naming !== null} onOpenChange={(o) => !o && setNaming(null)} title={naming?.id ? 'Rename view' : 'Save this view'}
        description={naming?.id ? undefined : 'Keeps these filters and sorting as a tab of its own, on every device.'}
        width="max-w-sm" footer={<><Button onClick={() => setNaming(null)}>Cancel</Button><Button variant="primary" disabled={!naming?.name.trim()} onClick={saveView}>{naming?.id ? 'Rename' : 'Save view'}</Button></>}>
        <form onSubmit={(e) => { e.preventDefault(); saveView(); }}>
          <Field label="Name">{(p) => <Input {...p} autoFocus maxLength={40} placeholder="e.g. Payroll this week" value={naming?.name ?? ''} onChange={(e) => setNaming((n) => n && { ...n, name: e.target.value })} />}</Field>
        </form>
      </Dialog>

      {/* The filters are one row: the search gives way to them, and where they still don't fit it scrolls sideways (on a phone under the search). The sort stays in sight. */}
      <div className="mb-3 flex items-center gap-2 max-sm:flex-wrap">
        <SearchInput ref={searchRef} value={f.search} onChange={(search) => patch({ search })} label="Search tasks" placeholder="Search tasks, clients, tags…" shortcut="/" className="max-sm:min-w-0 max-sm:flex-1 sm:w-52 sm:min-w-36 sm:shrink-[1000] lg:w-60 xl:w-72" />
        <div className="relative -m-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto p-1 [scrollbar-width:none] sm:basis-auto max-sm:order-last max-sm:-mx-4 max-sm:basis-[calc(100%+2rem)] max-sm:px-4">
          <FilterMenu label="Client" searchable options={clientOptions} selected={f.clients} onChange={(clients) => patch({ clients })} quiet={ofView} />
          <FilterMenu label="Status" options={TASK_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s], icon: <StatusIcon status={s} /> }))} selected={f.statuses} onChange={(statuses) => patch({ statuses })} quiet={ofView}
            summary={f.statuses.length === 3 && ['todo', 'in_progress', 'waiting'].every((s) => f.statuses.includes(s as never)) ? 'Open' : undefined} />
          <FilterMenu label="Priority" options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], icon: <PriorityIcon priority={p} /> }))} selected={f.priorities} onChange={(priorities) => patch({ priorities })} quiet={ofView} />
          <FilterMenu label="Type" options={TASK_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} selected={f.types} onChange={(types) => patch({ types })} quiet={ofView} />
          <Menu label="Due date filter" trigger={
            <button className={filterChip(f.due !== 'any', ofView)}>
              <span className="truncate">{f.due === 'any' ? 'Due date' : DUE_OPTIONS.find((o) => o.value === f.due)?.label}</span>
              <ChevronDown className="size-3.5 shrink-0 opacity-60" />
            </button>
          }>
            <MenuRadio value={f.due} onChange={(due) => patch({ due })} options={DUE_OPTIONS} />
          </Menu>
          {custom && <Button variant="ghost" onClick={() => setF({ ...BLANK_FILTER })} className="!px-2"><X /> Clear</Button>}
        </div>
        <div className="relative flex shrink-0 items-center gap-1 sm:pl-1">
          <span className="tnum mr-1 text-small whitespace-nowrap text-ink-3 max-xl:sr-only" aria-live="polite">{tasks.length} task{tasks.length === 1 ? '' : 's'}</span>
          <Menu align="end" label={layout === 'board' ? 'Sort' : 'Sort and group'} trigger={<Button variant="ghost" className="!px-2"><ArrowUpDown /> <span className="max-lg:sr-only">{SORT_OPTIONS.find((o) => o.value === f.sort)?.label}</span></Button>}>
            <MenuLabel>Sort by</MenuLabel>
            <MenuRadio value={f.sort} onChange={(sort) => patch({ sort })} options={SORT_OPTIONS} />
            {layout === 'list' && <>
              <MenuSeparator />
              <MenuLabel>Group by</MenuLabel>
              <MenuRadio value={groupBy} onChange={setGroupBy} options={GROUP_OPTIONS} />
            </>}
          </Menu>
        </div>
      </div>

      {layout === 'board' ? <TaskBoard tasks={tasks} finished={finished} /> : <Card>
        {tasks.length ? <TaskTable tasks={tasks} groupBy={groupBy === 'day' && f.sort === 'completed' ? 'completed' : groupBy} selection={selection} addRow={f.statuses.includes('done') ? undefined : {}} /> : (
          <EmptyState icon={activeView?.id === 'overdue' && !isFiltered({ ...f, due: 'any' }) ? CheckCircle2 : ListChecks} tone={activeView?.id === 'overdue' ? 'ok' : undefined}
            title={activeView?.id === 'overdue' ? 'Nothing overdue' : isFiltered(f) ? 'No tasks match these filters' : 'No tasks here'}
            body={activeView?.id === 'overdue' ? 'Everything due so far is done or has a new date.' : isFiltered(f) ? 'Try removing a filter or searching for something else.' : 'Tasks you add, and tasks created by recurring schedules, appear here.'}
            action={isFiltered(f) ? <Button onClick={() => setF(viewFilter('open'))}>Show all open tasks</Button> : <Button onClick={() => ui.openNewTask()}><Plus /> New task</Button>} />
        )}
      </Card>}
      <p className={cn('mt-3 hidden items-center gap-1.5 text-caption text-ink-3', layout === 'list' && tasks.length > 0 && 'md:pointer-fine:flex')}>
        <Kbd>↑</Kbd><Kbd>↓</Kbd> to move, <Kbd>D</Kbd> done, <Kbd>T</Kbd> tomorrow, <Kbd>X</Kbd> select, <Kbd>?</Kbd> for every shortcut
      </p>

      {/* On a phone the actions are icons only, so the bar fits the screen. */}
      {layout === 'list' && picked.length > 0 && (
        <div role="toolbar" aria-label="Selected tasks" className="sticky bottom-4 z-20 mx-auto mt-4 flex w-fit max-w-full animate-toast-in items-center gap-0.5 rounded-xl bg-side-active p-1.5 pl-3.5 text-body font-medium text-side-ink shadow-dialog max-md:bottom-[68px]">
          <span className="tnum mr-1.5">{picked.length}<span className="hidden sm:inline"> selected</span></span>
          <span aria-hidden className="mx-1 h-5 w-px bg-white/15" />
          <Tip label="Mark done" side="top"><button className={bar} aria-label="Mark selected done" onClick={() => bulk('marked done', { status: 'done' })}><Check className="size-4" /> <span className="hidden sm:inline">Done</span></button></Tip>
          <Tip label="Waiting for client" side="top"><button className={bar} aria-label="Set selected to waiting for client" onClick={() => bulk('set to waiting', { status: 'waiting' })}><Clock className="size-4" /> <span className="hidden sm:inline">Waiting</span></button></Tip>
          <Tip label={`Move to ${formatDayShort(actions.tomorrow)}`} side="top"><button className={bar} aria-label="Move selected to tomorrow" onClick={() => bulkMove(actions.tomorrow)}><CalendarClock className="size-4" /> <span className="hidden sm:inline">Tomorrow</span></button></Tip>
          <DatePicker value={null} today={today} onChange={bulkMove} trigger={
            <button className={bar}><span>Move<span className="hidden sm:inline"> to…</span></span> <ChevronDown className="size-3.5" /></button>
          } />
          <span aria-hidden className="mx-1 h-5 w-px bg-white/15" />
          <button aria-label="Clear selection" className={cn(bar, '!w-8 justify-center !px-0')} onClick={() => setSelected(new Set())}><X className="size-4" /></button>
        </div>
      )}
    </Page>
  );
}
