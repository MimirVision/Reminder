// Tasks left behind by a profile change: when a client turns out to have no employees, no auditor or a different
// company form, the tasks already made for those steps stay open. These offer to cancel them (with undo) or keep them.
// Nothing is cancelled on its own.

import { useState } from 'react';
import { ListX } from 'lucide-react';
import { useStore } from '../../data/store';
import { formatDayShort } from '../../lib/format';
import { MILESTONE, type MilestoneKey } from '../../lib/yearEnd';
import type { TaskStatus } from '../../lib/types';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Dialog } from '../../ui/overlay';
import { useToast } from '../../ui/toast';
import type { Season, SeasonRow } from './useSeason';

const WHY: Partial<Record<MilestoneKey, string>> = {
  payroll: 'no employees', shareholders: 'not an AS', auditor: 'not audited', approved: 'not an AS or SA', filed: 'not an AS or SA',
};

/** Why a step's tasks are left over: marked not applicable, or what in the profile leaves it out. */
function why(row: SeasonRow, key: MilestoneKey): string {
  const applies = MILESTONE[key].applies(row.data.profile);
  return applies ? 'marked not applicable' : WHY[key] ?? 'not in the profile';
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function useStrayFix(season: Season) {
  const { run } = useStore();
  const toast = useToast();
  const cancel = async (rows: SeasonRow[]) => {
    const tasks = rows.flatMap((r) => r.stray.map((s) => s.task));
    if (!tasks.length) return;
    const before = tasks.map((t) => [t.id, t.status] as [string, TaskStatus]);
    const ok = await run(async (r) => { for (const t of tasks) await r.updateOccurrence(t.id, { status: 'cancelled' }); return true; });
    if (ok) {
      toast.show(`Cancelled ${plural(tasks.length, 'task')} for steps that no longer apply`, {
        undo: () => void run(async (r) => { for (const [id, status] of before) await r.updateOccurrence(id, { status }); }),
      });
    }
  };
  const keep = async (rows: SeasonRow[]) => {
    const ok = await season.updateMany(rows.map((r) => r.client), (d, c) => {
      const ids = rows.find((r) => r.client.id === c.id)?.stray.map((s) => s.task.id) ?? [];
      return { ...d, keptTasks: [...new Set([...d.keptTasks, ...ids])].slice(-200) };
    });
    if (ok) toast.show(`Kept ${plural(rows.reduce((n, r) => n + r.stray.length, 0), 'task')}. Ledger won’t ask about ${rows.reduce((n, r) => n + r.stray.length, 0) === 1 ? 'it' : 'them'} again.`);
  };
  return { cancel, keep };
}

/** The leftover tasks of one or more clients, with Cancel and Keep for all of them. */
export function StrayList({ season, rows, showClient, className }: { season: Season; rows: SeasonRow[]; showClient?: boolean; className?: string }) {
  const { cancel, keep } = useStrayFix(season);
  const [busy, setBusy] = useState(false);
  const list = rows.filter((r) => r.stray.length);
  const n = list.reduce((s, r) => s + r.stray.length, 0);
  if (!n) return null;
  const act = async (fn: (rows: SeasonRow[]) => Promise<void>) => { setBusy(true); try { await fn(list); } finally { setBusy(false); } };
  return (
    <div role="region" aria-label="Tasks for steps that no longer apply" className={cn('rounded-lg border border-warn/40 bg-warn-soft px-3 py-2.5 text-[12.5px]', className)}>
      <p className="flex items-start gap-2 font-medium text-ink">
        <ListX className="mt-px size-4 shrink-0 text-warn" />
        {n === 1 ? 'An open task is for a step that no longer applies.' : `${n} open tasks are for steps that no longer apply.`}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1 pl-6 text-ink-2">
        {list.flatMap((r) => r.stray.map((s) => (
          <li key={s.task.id} className="flex flex-wrap items-baseline gap-x-2">
            {showClient && <span className="font-medium text-ink">{r.client.name}:</span>}
            <span>{s.task.title}</span>
            <span className="num text-[11.5px] text-ink-3">{formatDayShort(s.task.dueDate)}</span>
            <span className="text-[11.5px] text-ink-3">{MILESTONE[s.key].short}, {why(r, s.key)}</span>
          </li>
        )))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
        <Button size="sm" disabled={busy} onClick={() => void act(cancel)}>{n === 1 ? 'Cancel it' : `Cancel ${n} tasks`}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(keep)}>{n === 1 ? 'Keep it' : 'Keep them'}</Button>
      </div>
    </div>
  );
}

/** On the season page: a line when any client has leftover tasks, opening the list. */
export function StrayNotice({ season }: { season: Season }) {
  const [open, setOpen] = useState(false);
  const rows = season.rows.filter((r) => r.stray.length);
  const n = rows.reduce((s, r) => s + r.stray.length, 0);
  if (!n && !open) return null;
  return <>
    {n > 0 && (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-[12.5px] text-ink-2 print:hidden">
        <ListX className="size-4 text-warn" />
        <span>{n === 1 ? 'An open task is for a step that no longer applies' : `${n} open tasks are for steps that no longer apply`} to {rows.length === 1 ? rows[0].client.name : `${rows.length} clients`}.</span>
        <button className="font-medium text-accent hover:underline" onClick={() => setOpen(true)}>Review</button>
      </div>
    )}
    <Dialog open={open} onOpenChange={setOpen} title="Tasks for steps that no longer apply" width="max-w-xl"
      description="A profile change (no employees, no auditor, another company form) or a step marked not applicable leaves these open. Cancel them, or keep them if the work is still needed."
      footer={<Button onClick={() => setOpen(false)}>Done</Button>}>
      {n ? <StrayList season={season} rows={rows} showClient /> : <p className="text-[13px] text-ink-3">Nothing left to tidy.</p>}
    </Dialog>
  </>;
}
