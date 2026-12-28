import { useMemo, useState } from 'react';
import { CalendarX2, Pause, Plus, Repeat, Copy } from 'lucide-react';
import { FilterMenu } from '../components/FilterMenu';
import { Page } from '../components/Shell';
import { useUI } from '../components/ui-state';
import { useStore } from '../data/store';
import { formatDue } from '../lib/format';
import { SCHEDULE_STATUS_LABEL } from '../lib/labels';
import { describeDueRule, describeRecurrence, isPausedOn, recurrenceOf, shortDueRule, upcomingPeriods } from '../lib/recurrence';
import { isOpen, type Schedule, type ScheduleStatus } from '../lib/types';
import { Link } from '../router';
import { ClientAvatar } from '../ui/avatar';
import { Pill } from '../ui/badges';
import { Button, IconButton } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { SearchInput } from '../ui/field';
import { CopyScheduleDialog } from '../components/CopySchedule';
import { EmptyState } from '../ui/states';
import { byName, compareNames } from '../lib/names';

export function ScheduleList({ schedules, showClient = true, emptyAction }: { schedules: Schedule[]; showClient?: boolean; emptyAction?: () => void }) {
  const { snap, today, clientById, calendar } = useStore();
  const ui = useUI();
  const [copyFrom, setCopyFrom] = useState<Schedule | null>(null);
  const info = useMemo(() => new Map(schedules.map((s) => {
    const pauses = snap.pauses.filter((p) => p.scheduleId === s.id);
    const next = s.status === 'ended' ? undefined : upcomingPeriods(recurrenceOf(s, calendar), today, 6).find((p) => !isPausedOn(p.due, pauses));
    const tasks = snap.occurrences.filter((o) => o.scheduleId === s.id);
    return [s.id, { next, total: tasks.length, open: tasks.filter((o) => isOpen(o.status)).length }];
  })), [schedules, snap.pauses, snap.occurrences, today, calendar]);

  if (!schedules.length) {
    return (
      <Card>
        <EmptyState icon={Repeat} title="No recurring schedules" body="A schedule describes work that repeats, such as monthly bookkeeping or a two-monthly VAT return. Ledger then creates each period’s task and checks that none are missing."
          action={emptyAction && <Button variant="primary" onClick={emptyAction}><Plus /> New schedule</Button>} />
      </Card>
    );
  }
  // Grouped by client: with dozens of schedules, the client is the natural way to scan them.
  const groups: [string, Schedule[]][] = [];
  for (const s of schedules) {
    const last = groups[groups.length - 1];
    if (showClient && last && last[0] === s.clientId) last[1].push(s);
    else groups.push([showClient ? s.clientId : '', [s]]);
  }
  return (
    <Card className="@container">
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr className="sticky top-[52px] z-10 h-9 border-b border-line text-left text-caption text-ink-3 [&>th]:bg-surface">
            <th className="pl-[18px] font-medium">Schedule</th>
            <th className="col-wide w-[28%] pr-3 font-medium">Due</th>
            <th className="w-24 pr-3 font-medium sm:w-32">Next due</th>
            <th className="col-sm w-22 text-right font-medium">Open</th>
            <th className="col-sm w-14 pr-3 font-medium"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        {groups.map(([clientId, list], gi) => (
          <tbody key={`${clientId}-${gi}`}>
            {showClient && (
              <tr className={cn('h-10 border-b border-line/70 bg-band', gi > 0 && 'border-t border-t-line')}>
                <th colSpan={5} scope="rowgroup" className="pl-[18px] text-left text-small font-semibold text-ink">
                  <Link to={`/clients/${clientId}`} className="inline-flex items-center gap-2.5 hover:text-accent">
                    <ClientAvatar id={clientId} name={clientById.get(clientId)?.name ?? ''} />{clientById.get(clientId)?.name}
                  </Link>
                  <span className="num ml-2 font-normal text-ink-3">{list.length}</span>
                </th>
              </tr>
            )}
            {list.map((s) => {
              const i = info.get(s.id)!;
              return (
                <tr key={s.id} className="group h-(--row-h) cursor-default border-b border-line/70 last:border-b-0 hover:bg-hover/70" onClick={() => ui.openSchedule({ mode: 'edit', id: s.id })}>
                  <td className="max-w-0 pr-3 pl-[18px]">
                    {/* One line on wide screens; title over its rhythm on a phone. */}
                    <div className="flex min-w-0 flex-col py-1 sm:flex-row sm:items-baseline sm:gap-2">
                      <button className="truncate text-left text-body font-medium hover:text-accent" onClick={(e) => { e.stopPropagation(); ui.openSchedule({ mode: 'edit', id: s.id }); }}>{s.title}</button>
                      <span className="truncate text-small text-ink-3 sm:shrink-0">{describeRecurrence(s)}{!s.autoGenerate && ' · check only'}{s.status !== 'active' && <span className="sm:hidden"> · {SCHEDULE_STATUS_LABEL[s.status]}</span>}</span>
                      {s.status !== 'active' && (
                        <Pill tone={s.status === 'paused' ? 'warn' : 'neutral'} className="self-center max-sm:hidden">{s.status === 'paused' ? <Pause /> : <CalendarX2 />}{SCHEDULE_STATUS_LABEL[s.status]}</Pill>
                      )}
                    </div>
                  </td>
                  <td className="col-wide max-w-0 truncate pr-3 text-small text-ink-2" title={describeDueRule(s.dueRule)}>{shortDueRule(s.dueRule)}</td>
                  <td className="num pr-3 text-small text-ink-2">{i.next ? formatDue(i.next.due, today) : <span className="text-ink-3">None</span>}</td>
                  {/* Open now, of all it has created so far. */}
                  <td className="num col-sm text-right text-small text-ink-3"><span className={cn(i.open > 0 && 'font-medium text-ink')}>{i.open}</span> of {i.total}</td>
                  <td className="col-sm pr-3 text-right">
                    <IconButton label={`Copy “${s.title}” to other clients`} size="sm" title="Copy to other clients"
                      className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      onClick={(e) => { e.stopPropagation(); setCopyFrom(s); }}><Copy /></IconButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      {copyFrom && <CopyScheduleDialog schedule={copyFrom} open onOpenChange={(o) => { if (!o) setCopyFrom(null); }} />}
    </Card>
  );
}

export function Recurring() {
  const { snap, clientById } = useStore();
  const ui = useUI();
  const [q, setQ] = useState('');
  const [clients, setClients] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<ScheduleStatus[]>(['active', 'paused']);
  // Ended schedules are out of the way until asked for; that is the normal list, not a filter in use.
  const usual = statuses.length === 2 && !statuses.includes('ended');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return snap.schedules
      .filter((x) => (!clients.length || clients.includes(x.clientId)) && (!statuses.length || statuses.includes(x.status)))
      .filter((x) => !s || `${x.title} ${clientById.get(x.clientId)?.name ?? ''}`.toLowerCase().includes(s))
      .sort((a, b) => compareNames(clientById.get(a.clientId)?.name ?? '', clientById.get(b.clientId)?.name ?? '') || a.title.localeCompare(b.title));
  }, [snap.schedules, q, clients, statuses, clientById]);

  return (
    <Page title="Recurring Work" subtitle={<p className="max-w-2xl text-pretty">Each schedule makes one task per period. Changing or ending one never touches work that is done.</p>}
      actions={<Button onClick={() => ui.openSchedule({ mode: 'new' })}><Plus /> New schedule</Button>}>
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} label="Search schedules" className="w-full sm:w-64" />
        <FilterMenu label="Client" searchable options={[...snap.clients].sort(byName).map((c) => ({ value: c.id, label: c.name }))} selected={clients} onChange={setClients} />
        <FilterMenu label="Status" options={(['active', 'paused', 'ended'] as ScheduleStatus[]).map((s) => ({ value: s, label: SCHEDULE_STATUS_LABEL[s] }))} selected={statuses} onChange={setStatuses}
          quiet={usual} summary={usual ? 'Status' : undefined} />
        <span className="num ml-auto text-small text-ink-3">{list.length} schedule{list.length === 1 ? '' : 's'}</span>
      </div>
      <ScheduleList schedules={list} emptyAction={() => ui.openSchedule({ mode: 'new' })} />
    </Page>
  );
}
