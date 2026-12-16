// The clients ready to start: everything they send is in and the closing work hasn't begun, most urgent first, so the
// next one to pick up is always at the top. Starting one puts its closing step in progress (and its closing tasks, when
// it has them) until the reconciliation and entries checklist is done. After them come the clients with only a little
// still missing, with what it is, for when you would rather start on the rest than wait.
import { useState } from 'react';
import { CheckCircle2, CirclePlay, Hourglass, Play } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays, isoWeek, startOfWeek } from '../../lib/dates';
import type { MilestoneEntry, QueueItem, YearEndData } from '../../lib/yearEnd';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { useToast } from '../../ui/toast';
import { dayMonth, FormPill, Panel } from './bits';
import type { Season, SeasonRow } from './useSeason';

/** Starts the closing work for a client, with an undo. */
export function useStartClosing(season: Season) {
  const { patchOccurrence } = useStore();
  const toast = useToast();
  return async (r: SeasonRow) => {
    const closing = r.views.find((v) => v.key === 'closing');
    // Its tasks, when it has them, say where the step stands: those not begun are now in progress.
    const tasks = closing?.source === 'tasks' ? closing.tasks.filter((t) => t.status === 'todo') : [];
    const before = { startedOn: r.data.startedOn, closing: r.data.milestones.closing };
    const withClosing = (d: YearEndData, entry: MilestoneEntry | undefined): YearEndData['milestones'] => {
      const m = { ...d.milestones };
      if (entry) m.closing = entry; else delete m.closing;
      return m;
    };
    const ok = await season.update(r.client, (d) => {
      const entry = d.milestones.closing;
      if (entry?.state !== 'todo') return { ...d, startedOn: season.today };
      // "To do" set by hand would keep it from starting: the step follows the start from now on.
      const rest = { ...entry };
      delete rest.state;
      return { ...d, startedOn: season.today, milestones: withClosing(d, rest) };
    });
    if (!ok) return;
    for (const t of tasks) await patchOccurrence(t.id, { status: 'in_progress' });
    toast.show(`Started ${r.client.name}: the closing work is in progress`, {
      undo: () => {
        void season.update(r.client, (d) => ({ ...d, startedOn: before.startedOn, milestones: withClosing(d, before.closing) }));
        for (const t of tasks) void patchOccurrence(t.id, { status: 'todo' });
      },
    });
  };
}

/** Where a queued client stands, in a line: since when it's all in (or what's missing), the closing date, the plan. */
function details(q: QueueItem, today: string): { text: string; tone?: 'warn' }[] {
  const out: { text: string; tone?: 'warn' }[] = [];
  if (q.ready) {
    if (q.since) {
      const days = diffDays(today, q.since);
      out.push({ text: `All in since ${dayMonth(q.since)}${days >= 7 ? `, ${days} days ago` : ''}` });
    } else out.push({ text: 'Documents done' });
  }
  out.push({ text: `Closing ${q.closing.def.kind === 'deadline' ? 'deadline' : 'target'} ${dayMonth(q.closing.due.date)}` });
  const week = startOfWeek(today);
  if (q.startBy <= week) out.push({ text: 'start this week to make it', tone: 'warn' });
  else if (diffDays(q.startBy, week) <= 21) out.push({ text: `start by week ${isoWeek(q.startBy).week}` });
  out.push({ text: q.plannedWeek ? `planned for week ${isoWeek(q.plannedWeek).week}` : 'not planned' });
  return out;
}

const s = (n: number) => (n === 1 ? '' : 's');

export function ReadyQueue({ season, onOpen, limit = 5 }: { season: Season; onOpen: (id: string) => void; limit?: number }) {
  const { queue, rows, today } = season;
  const start = useStartClosing(season);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const rowOf = new Map(rows.map((r) => [r.client.id, r]));
  // Once every closing has begun there is no queue to show.
  if (!rows.some((r) => r.views.some((v) => v.key === 'closing' && v.state === 'todo'))) return null;
  const ready = queue.filter((q) => q.ready);
  const nearly = queue.filter((q) => !q.ready);
  const shown = all ? ready : ready.slice(0, limit);
  const hours = Math.round(ready.reduce((n, q) => n + q.hours, 0) * 10) / 10;
  const go = async (r: SeasonRow) => { setBusy(r.client.id); await start(r); setBusy(null); };

  return (
    <Panel title="Ready to start" icon={CirclePlay}
      sub="Everything from these clients is in and the closing work hasn’t begun. The one to start first is at the top."
      actions={ready.length > 0 && <span className="num pt-1 text-[12px] text-ink-3">{ready.length} client{s(ready.length)} · {hours} h</span>}>
      {ready.length ? (
        <ol aria-label="Queue" className="-mx-2 flex flex-col">
          {shown.map((q, i) => {
            const r = rowOf.get(q.clientId);
            if (!r) return null;
            return (
              <li key={q.clientId} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-hover/60">
                <span className={cn('num flex size-6 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold', i === 0 ? 'bg-accent text-on-accent' : 'bg-accent-soft text-accent-ink')}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <button onClick={() => onOpen(q.clientId)} className="truncate text-[13px] font-medium hover:text-accent hover:underline">{r.client.name}</button>
                    <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
                    {i === 0 && <span className="hidden shrink-0 text-[11px] font-medium text-accent sm:inline">Next up</span>}
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-3">
                    {details(q, today).map((d, k) => <span key={k}>{k > 0 && ' · '}<span className={cn(d.tone === 'warn' && 'font-medium text-warn')}>{d.text}</span></span>)}
                  </span>
                </span>
                <span className="num hidden shrink-0 text-[12px] text-ink-3 sm:inline">{q.hours} h</span>
                <Button size="sm" variant={i === 0 ? 'primary' : 'secondary'} loading={busy === q.clientId} aria-label={`Start ${r.client.name}`} onClick={() => void go(r)}>
                  <Play /> Start
                </Button>
              </li>
            );
          })}
          {ready.length > limit && (
            <li><button onClick={() => setAll(!all)} className="w-full rounded-lg py-1.5 text-[12px] font-medium text-ink-3 hover:bg-hover hover:text-ink">{all ? 'Show fewer' : `Show all ${ready.length}`}</button></li>
          )}
        </ol>
      ) : (
        <p className="flex items-start gap-2.5 text-[12.5px] text-ink-2">
          <CheckCircle2 className="mt-px size-5 shrink-0 text-ink-3" />
          <span>No client has everything in yet. A client joins the queue when the last document from them is ticked off, or when its documents step is marked done.</span>
        </p>
      )}

      {nearly.length > 0 && (
        <div className={cn('flex flex-col', ready.length ? 'mt-3 border-t border-line pt-3' : 'mt-4')}>
          <p className="flex items-center gap-2 text-[12.5px] font-medium text-ink-2"><Hourglass className="size-3.5 text-ink-3" /> Nearly ready <span className="num font-normal text-ink-3">{nearly.length}</span></p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">Only a little still to come. Start on the rest if you would rather not wait.</p>
          <ul aria-label="Nearly ready" className="-mx-2 mt-1 flex flex-col">
            {nearly.map((q) => {
              const r = rowOf.get(q.clientId);
              if (!r) return null;
              return (
                <li key={q.clientId} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-hover/60">
                  <span className="min-w-0 flex-1">
                    <button onClick={() => onOpen(q.clientId)} className="block max-w-full truncate text-left text-[12.5px] font-medium hover:text-accent hover:underline">{r.client.name}</button>
                    <span className="block truncate text-[11.5px] text-ink-3" title={q.missing.map((d) => d.text).join('; ')}>Waiting on {q.missing.map((d) => d.text).join('; ')}</span>
                  </span>
                  <Button size="sm" variant="ghost" loading={busy === q.clientId} aria-label={`Start ${r.client.name} anyway`} onClick={() => void go(r)}>Start anyway</Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** On a client's season: it is ready (or nearly) to start, and where it is in the queue. */
export function ReadyBanner({ season, row }: { season: Season; row: SeasonRow }) {
  const start = useStartClosing(season);
  const [busy, setBusy] = useState(false);
  const ready = season.queue.filter((q) => q.ready);
  const q = season.queue.find((x) => x.clientId === row.client.id);
  if (!q) return null;
  const place = ready.findIndex((x) => x.clientId === row.client.id) + 1;
  const go = async () => { setBusy(true); await start(row); setBusy(false); };
  return (
    <div role="group" aria-label="Ready to start" className={cn('mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5', q.ready ? 'border-accent/30 bg-accent-soft/60' : 'border-line bg-sunken/60')}>
      {q.ready ? <CirclePlay className="size-4 shrink-0 text-accent" /> : <Hourglass className="size-4 shrink-0 text-ink-3" />}
      <p className="min-w-0 flex-1 basis-48 text-[12.5px] text-ink-2">
        {q.ready
          ? <><span className="font-medium text-ink">Ready to start</span>: everything from the client is in. {place === 1 ? 'First' : <>Number <span className="num">{place}</span></>} in the queue of <span className="num">{ready.length}</span>.</>
          : <><span className="font-medium text-ink">Nearly ready</span>: waiting on {q.missing.map((d) => d.text).join('; ')}.</>}
      </p>
      <Button size="sm" variant={q.ready ? 'primary' : 'secondary'} loading={busy} onClick={() => void go()}><Play /> {q.ready ? 'Start the closing' : 'Start anyway'}</Button>
    </div>
  );
}
