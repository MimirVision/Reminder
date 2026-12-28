import { useMemo, useState } from 'react';
import { Archive, CalendarPlus, CheckCircle2, ChevronRight, Edit3, ListChecks, Mail, MoreHorizontal, Phone, Pin, PinOff, Repeat, RotateCcw, Trash2, Users } from 'lucide-react';
import { ClientDocuments, outstanding } from '../components/ClientDocuments';
import { ActivityList } from '../components/ActivityList';
import { ClientPanel } from '../components/ClientPanel';
import { Page } from '../components/Shell';
import { ClientDialog } from '../components/TaskForms';
import { RegistryWork } from '../components/Registry';
import { ClientYearEnd } from '../components/yearEnd/ClientSeason';
import { TaskTable } from '../components/TaskTable';
import { usePageClient, useUI } from '../components/ui-state';
import { useStore } from '../data/store';
import { sortTasks } from '../lib/filters';
import { formatDue } from '../lib/format';
import { PHONE, useMedia } from '../lib/media';
import { sortMeetings } from '../lib/meetings';
import { isOpen, type Meeting } from '../lib/types';
import { Link, useRoute } from '../router';
import { ClientAvatar } from '../ui/avatar';
import { Pill } from '../ui/badges';
import { Button, buttonCls, IconButton } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Notice } from '../ui/notice';
import { Confirm, Menu, MenuItem, MenuSeparator } from '../ui/overlay';
import { EmptyState } from '../ui/states';
import { Tabs, type TabItem } from '../ui/tabs';
import { useClientStats } from './Clients';
import { ScheduleList } from './Recurring';

type Tab = 'open' | 'recurring' | 'completed' | 'meetings' | 'documents' | 'yearEnd' | 'activity';

function MeetingRows({ label, meetings, past, onOpen }: { label: string; meetings: Meeting[]; past?: boolean; onOpen: (m: Meeting) => void }) {
  const { today } = useStore();
  if (!meetings.length) return null;
  return (
    <section aria-label={label} className="border-t border-line first:border-t-0">
      <h3 className="flex h-9 items-center gap-2 border-b border-line/70 bg-band px-[18px] text-small font-semibold text-ink-2">{label}<span className="num font-normal text-ink-3">{meetings.length}</span></h3>
      <ul className="divide-y divide-line/70">
        {meetings.map((m) => (
          <li key={m.id}>
            <button onClick={() => onOpen(m)} className={cn('flex min-h-(--row-h) w-full items-center gap-4 px-[18px] py-1.5 text-left hover:bg-hover/70', past && 'text-ink-3')}>
              <span className="num w-32 shrink-0 text-small text-ink-2">{formatDue(m.date, today)} · {m.start}</span>
              <span className="min-w-0 flex-1 truncate text-body font-medium">{m.title}</span>
              {m.location && <span className="max-w-48 shrink-0 truncate text-small text-ink-3 max-sm:hidden">{m.location}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ClientDetail({ id }: { id: string }) {
  const { snap, clientById, run, today, repo } = useStore();
  const ui = useUI();
  const { navigate } = useRoute();
  const phone = useMedia(PHONE);
  usePageClient(id);
  const client = clientById.get(id);
  const stats = useClientStats().get(id);
  const [tab, setTab] = useState<Tab>('open');
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);

  const tasks = useMemo(() => snap.occurrences.filter((o) => o.clientId === id), [snap.occurrences, id]);
  const open = useMemo(() => sortTasks(tasks.filter((o) => isOpen(o.status)), 'due', clientById), [tasks, clientById]);
  const done = useMemo(() => sortTasks(tasks.filter((o) => !isOpen(o.status)), 'completed', clientById), [tasks, clientById]);
  const schedules = snap.schedules.filter((s) => s.clientId === id);
  const clientMeetings = useMemo(() => sortMeetings(snap.meetings.filter((m) => m.clientId === id)), [snap.meetings, id]);
  const upcomingMeetings = clientMeetings.filter((m) => m.date >= today);
  const activity = snap.activity.filter((a) => a.clientId === id);

  if (!client) {
    return <Page title="Client"><EmptyState icon={ListChecks} title="Client not found" body="It may have been deleted." action={<Button onClick={() => navigate('/clients')}>Back to clients</Button>} /></Page>;
  }
  const archived = client.status === 'archived';
  const isPinned = (snap.workspace.settings.pinnedClients ?? []).includes(id);
  const tabs: TabItem<Tab>[] = [
    { id: 'open', label: 'Open tasks', count: open.length }, { id: 'recurring', label: 'Recurring', count: schedules.length },
    { id: 'completed', label: 'Completed', count: done.length },
    ...(repo.meetings ? [{ id: 'meetings' as const, label: 'Meetings', count: upcomingMeetings.length || undefined }] : []),
    ...(repo.current ? [{ id: 'documents' as const, label: 'Documents', count: outstanding(client).length || undefined }] : []),
    ...(repo.yearEnd ? [{ id: 'yearEnd' as const, label: 'Årsoppgjør' }] : []),
    { id: 'activity', label: 'Activity' },
  ];

  const overdue = stats?.overdue ?? 0, late = outstanding(client).length;
  const togglePin = () => {
    const cur = snap.workspace.settings.pinnedClients ?? [];
    const next = isPinned ? cur.filter((x) => x !== id) : [...cur, id];
    void run((r) => r.updateWorkspace({ settings: { ...snap.workspace.settings, pinnedClients: next } }), { success: isPinned ? 'Removed from the sidebar' : 'Pinned to the sidebar' });
  };
  const reactivate = () => run((r) => r.updateClient(id, { status: 'active' }), { generate: true, success: 'Client reactivated' });
  const addSchedule = () => ui.openSchedule({ mode: 'new', clientId: id });
  const bookMeeting = () => ui.openMeeting({ mode: 'new', clientId: id });
  const canMeet = !!repo.meetings && !archived;

  return (
    <Page title={client.name} hideTitle crumb={
      <span className="flex min-w-0 items-center gap-1.5">
        <Link to="/clients" className="text-ink-3 hover:text-ink">Clients</Link>
        <ChevronRight className="size-3.5 shrink-0 text-ink-3" />
        <span className="truncate font-medium text-ink-2">{client.name}</span>
      </span>
    }>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3.5">
        <div className="flex min-w-0 flex-[1_1_20rem] items-center gap-3.5">
          <ClientAvatar id={client.id} name={client.name} size="lg" className={cn(archived && 'opacity-50')} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-display leading-tight font-semibold">{client.name}</h1>
              {archived && <Pill>Archived</Pill>}
            </div>
            <p className="num mt-0.5 flex flex-wrap items-center gap-x-2 text-small text-ink-3">
              {overdue > 0 && <><span className="font-medium text-danger max-sm:w-full">{overdue} overdue</span><span aria-hidden className="max-sm:hidden">·</span></>}
              {stats?.next
                ? <span>Next: <span className="text-ink-2">{stats.nextTitle}</span>, <span className={stats.next === today ? 'font-medium text-accent-ink' : 'text-ink-2'}>{formatDue(stats.next, today).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}</span></span>
                : <span>{overdue ? 'Nothing else is due' : 'Nothing is due'}</span>}
              {late > 0 && <><span aria-hidden className="max-sm:hidden">·</span><button onClick={() => setTab('documents')} className="font-medium text-warn hover:underline">{late} document{late === 1 ? '' : 's'} outstanding</button></>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 max-md:w-full">
          {archived ? <Button onClick={reactivate}><RotateCcw /> Reactivate</Button> : phone ? <>
            {/* On a phone the useful thing is to reach the client; the rest is in the menu. */}
            {client.contactPhone && <a href={`tel:${client.contactPhone.replace(/\s/g, '')}`} className={cn(buttonCls(), 'flex-1')}><Phone /> Call</a>}
            {client.contactEmail && <a href={`mailto:${client.contactEmail}`} className={cn(buttonCls(), 'flex-1')}><Mail /> Email</a>}
            {!(client.contactPhone && client.contactEmail) && canMeet && <Button onClick={bookMeeting} className="flex-1"><CalendarPlus /> New meeting</Button>}
          </> : <>
            <Button onClick={addSchedule}><Repeat /> Add schedule</Button>
            {canMeet && <Button onClick={bookMeeting}><CalendarPlus /> New meeting</Button>}
          </>}
          <Menu align="end" label="More client actions" trigger={<IconButton label="More client actions"><MoreHorizontal /></IconButton>}>
            {phone && !archived && <>
              <MenuItem onSelect={addSchedule}><Repeat /> Add schedule</MenuItem>
              {canMeet && client.contactPhone && client.contactEmail && <MenuItem onSelect={bookMeeting}><CalendarPlus /> New meeting</MenuItem>}
              <MenuSeparator />
            </>}
            <MenuItem onSelect={() => setEditing(true)}><Edit3 /> Edit details</MenuItem>
            {!archived && <MenuItem onSelect={togglePin}>{isPinned ? <><PinOff /> Unpin from sidebar</> : <><Pin /> Pin to sidebar</>}</MenuItem>}
            {!archived && <><MenuSeparator /><MenuItem onSelect={() => setConfirm('archive')}><Archive /> Archive client</MenuItem></>}
            {tasks.length === 0 && schedules.length === 0 && <><MenuSeparator /><MenuItem danger onSelect={() => setConfirm('delete')}><Trash2 /> Delete client</MenuItem></>}
          </Menu>
        </div>
      </div>
      <RegistryWork client={client} />
      {archived && (
        <Notice icon={Archive} title="This client is archived." className="mb-5">
          Its history is kept, but its schedules no longer create tasks. Reactivate it to go on.
        </Notice>
      )}

      <div className="@container">
        <div className="flex flex-col gap-4 @min-[960px]:grid @min-[960px]:grid-cols-[minmax(0,1fr)_308px] @min-[960px]:items-start @min-[960px]:gap-x-6">
          <div className="min-w-0">
            <Tabs label="Client" items={tabs} value={tab} onChange={setTab} className="mb-3.5" />
            {tab === 'open' && (
              <Card>
                {open.length || !archived
                  ? <TaskTable tasks={open} showClient={false} addRow={archived ? undefined : { clientId: id }} groupBy="day" />
                  : <EmptyState compact icon={CheckCircle2} title="No open tasks" />}
              </Card>
            )}
            {tab === 'recurring' && <ScheduleList schedules={schedules} showClient={false} emptyAction={!archived ? addSchedule : undefined} />}
            {tab === 'completed' && (
              <Card>{done.length ? <TaskTable tasks={done} showClient={false} groupBy="completed" /> : <EmptyState compact icon={ListChecks} title="Nothing completed yet" body="Finished tasks are kept here, with the day they were done." />}</Card>
            )}
            {tab === 'meetings' && (
              <Card>
                {clientMeetings.length ? <>
                  <MeetingRows label="Coming up" meetings={upcomingMeetings} onOpen={(m) => ui.openMeeting({ mode: 'edit', id: m.id })} />
                  <MeetingRows label="Held" past meetings={clientMeetings.filter((m) => m.date < today).reverse()} onOpen={(m) => ui.openMeeting({ mode: 'edit', id: m.id })} />
                </> : <EmptyState compact icon={Users} title="No meetings yet" body="Meetings you book with this client show up here and in the calendar."
                  action={!archived && <Button onClick={bookMeeting}><CalendarPlus /> New meeting</Button>} />}
              </Card>
            )}
            {tab === 'documents' && <ClientDocuments client={client} disabled={archived} />}
            {tab === 'yearEnd' && <ClientYearEnd client={client} />}
            {tab === 'activity' && <Card className="px-[18px] py-2"><ActivityList items={activity} empty="No activity recorded yet." limit={100} /></Card>}
          </div>
          <ClientPanel client={client} onEdit={() => setEditing(true)} className="@max-[960px]:order-first @min-[960px]:sticky @min-[960px]:top-[72px]" />
        </div>
      </div>

      <ClientDialog open={editing} onOpenChange={setEditing} client={client} />
      <Confirm open={confirm === 'archive'} onOpenChange={(o) => !o && setConfirm(null)} tone="primary" title={`Archive ${client.name}?`} confirmLabel="Archive client"
        body="All tasks and history are kept. Its schedules stop creating tasks. Open tasks stay open; you can reactivate the client at any time."
        onConfirm={() => run((r) => r.updateClient(id, { status: 'archived' }), { success: 'Client archived' })} />
      <Confirm open={confirm === 'delete'} onOpenChange={(o) => !o && setConfirm(null)} title={`Delete ${client.name}?`} confirmLabel="Delete client"
        body="This client has no tasks or schedules, so nothing else is affected. This can’t be undone."
        onConfirm={async () => { const ok = await run(async (r) => { await r.deleteClient(id); return true; }, { success: 'Client deleted' }); if (ok) navigate('/clients'); }} />
    </Page>
  );
}
