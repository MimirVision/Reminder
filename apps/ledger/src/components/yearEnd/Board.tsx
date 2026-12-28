// The step board: one column per step of the year-end, each client a card in the column of its next step. Its date
// turns amber as a deadline nears and red once it has passed. Drag a card to a later column (or press its tick) to
// mark the steps in between done; the client's panel has every step for anything finer.

import { useMemo, useState, type DragEvent } from 'react';
import { Check, CircleCheckBig } from 'lucide-react';
import { boardColumn, MILESTONES, stepsBefore, type MilestoneKey, type YearEndData } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Bar } from '../../ui/meter';
import { useToast } from '../../ui/toast';
import { dayMonth, daysText, FormPill, urgency } from './bits';
import type { Season, SeasonRow } from './useSeason';
import { byName } from '../../lib/names';

type Col = MilestoneKey | 'done';

const NEAR = { overdue: 'font-medium text-danger', soon: 'font-medium text-warn', later: 'text-ink-3' } as const;

export function Board({ season, onOpen }: { season: Season; onOpen: (r: SeasonRow) => void }) {
  const toast = useToast();
  const [over, setOver] = useState<Col | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  // Only the steps at least one client in the season has, in their order, then Done.
  const columns = useMemo(() => {
    const used = new Set(season.rows.flatMap((r) => r.views.filter((v) => v.state !== 'na').map((v) => v.key)));
    return [...MILESTONES.filter((m) => used.has(m.key)).map((m) => ({ key: m.key as Col, label: m.short })), { key: 'done' as Col, label: 'Ferdig' }];
  }, [season.rows]);
  const byCol = useMemo(() => {
    const m = new Map<Col, SeasonRow[]>();
    for (const r of season.rows) {
      const c = boardColumn(r.views);
      m.set(c, [...(m.get(c) ?? []), r]);
    }
    // Most urgent first within a column.
    for (const list of m.values()) list.sort((a, b) => (a.next?.daysLeft ?? 9999) - (b.next?.daysLeft ?? 9999) || byName(a.client, b.client));
    return m;
  }, [season.rows]);

  const moveTo = async (r: SeasonRow, target: Col) => {
    const keys = stepsBefore(r.views, target);
    if (!keys.length) {
      if (boardColumn(r.views) !== target) toast.show('To reopen a step, open the client and set it there.');
      return;
    }
    const today = season.today;
    const ok = await season.update(r.client, (d: YearEndData) => ({
      ...d, milestones: { ...d.milestones, ...Object.fromEntries(keys.map((k) => [k, { ...(d.milestones[k] ?? {}), state: 'done' as const, on: today }])) },
    }));
    if (ok) {
      const names = keys.map((k) => MILESTONES.find((m) => m.key === k)!.short.toLowerCase());
      toast.show(`${r.client.name}: ${names.join(', ')} done`, {
        undo: () => void season.update(r.client, (d) => ({ ...d, milestones: Object.fromEntries(Object.entries(d.milestones).map(([k, v]) => [k, keys.includes(k as MilestoneKey) ? r.data.milestones[k as MilestoneKey] ?? {} : v])) })),
      });
    }
  };

  const drop = (e: DragEvent, col: Col) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/x-ledger-client') || dragging;
    const r = season.rows.find((x) => x.client.id === id);
    setDragging(null);
    if (r) void moveTo(r, col);
  };

  return (
    <section aria-label="Step board" className="flex flex-col gap-3">
      <p className="text-small text-ink-3">Each client sits at its next step. Drag a card to the right, or press its circle, to mark the steps in between done.</p>
      {/* The columns run past the page's edge, so it is plain there are more. */}
      <div className="-mx-4 relative overflow-x-auto px-4 pb-3 max-md:snap-x max-md:snap-proximity md:-mx-8 md:px-8">
        <div className="flex min-w-max items-start gap-3">
          {columns.map((col) => {
            const list = byCol.get(col.key) ?? [];
            const due = season.summary.find((x) => x.key === col.key)?.date;
            return (
              <div key={col.key} role="group" aria-label={`${col.label}: ${list.length} client${list.length === 1 ? '' : 's'}`}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(col.key); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
                onDrop={(e) => drop(e, col.key)}
                className={cn('flex shrink-0 snap-center flex-col rounded-xl px-2 pb-2 transition-[background-color,box-shadow]', list.length ? 'w-[264px]' : 'w-[180px]', over === col.key ? 'bg-accent-soft ring-2 ring-accent/30' : 'bg-well')}>
                <header className="flex h-11 items-center gap-2 px-1.5">
                  {col.key === 'done' && <CircleCheckBig className="size-4 shrink-0 text-ok" aria-hidden />}
                  <h2 className={cn('truncate text-body font-semibold', !list.length && 'text-ink-2')} lang="nb">{col.label}</h2>
                  <span className="num text-small text-ink-3">{list.length || ''}</span>
                  {due && <span className="num ml-auto shrink-0 text-caption text-ink-3">{dayMonth(due)}</span>}
                </header>
                <ul className="flex max-h-[max(420px,calc(100dvh-290px))] min-h-20 flex-col gap-2 overflow-y-auto [scrollbar-width:thin]">
                  {list.map((r) => <BoardCard key={r.client.id} row={r} col={col.key} onOpen={() => onOpen(r)} onNext={() => r.next && void moveTo(r, nextCol(columns.map((c) => c.key), r.next.key))}
                    onDragStart={(e) => { e.dataTransfer.setData('text/x-ledger-client', r.client.id); e.dataTransfer.effectAllowed = 'move'; setDragging(r.client.id); }}
                    onDragEnd={() => { setDragging(null); setOver(null); }} dragging={dragging === r.client.id} />)}
                  {!list.length && <li className="px-1.5 py-6 text-center text-small text-ink-3">{col.key === 'done' ? 'No one yet' : 'No one here'}</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** The column after a step: where a client goes when that step is done. */
const nextCol = (cols: Col[], key: MilestoneKey): Col => cols[cols.indexOf(key) + 1] ?? 'done';

function BoardCard({ row, col, onOpen, onNext, onDragStart, onDragEnd, dragging }: {
  row: SeasonRow; col: Col; onOpen: () => void; onNext: () => void; onDragStart: (e: DragEvent) => void; onDragEnd: () => void; dragging: boolean;
}) {
  const v = row.next;
  return (
    <li draggable={col !== 'done'} onDragStart={onDragStart} onDragEnd={onDragEnd}
      className={cn('group flex gap-2.5 rounded-[10px] border border-line bg-surface p-3 shadow-card transition-[border-color,box-shadow,opacity] hover:border-line-strong hover:shadow-soft', col !== 'done' && 'cursor-grab active:cursor-grabbing', dragging && 'opacity-40')}>
      {v ? (
        <button onClick={onNext} aria-label={`Mark ${v.label} done for ${row.client.name}`} title={`Mark “${v.def.short}” done`}
          className="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-control text-transparent transition-colors hover:border-ok hover:bg-ok-soft hover:text-ok focus-visible:text-ok">
          <Check className="size-2.5" strokeWidth={3.5} />
        </button>
      ) : <span aria-hidden className="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-ok text-surface"><Check className="size-2.5" strokeWidth={3.5} /></span>}
      <div className="min-w-0 flex-1">
        <button onClick={onOpen} className="block w-full text-left text-body leading-snug font-semibold hover:text-accent"><span className="line-clamp-2">{row.client.name}</span></button>
        <p className="mt-1.5 flex items-center gap-1.5 text-small">
          <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />
          {v ? <span className={cn('num truncate', NEAR[urgency(v)])}>{daysText(v.daysLeft).replace(/^./, (c) => c.toUpperCase())}</span> : <span className="text-ok">All steps done</span>}
        </p>
        <div className="mt-2.5 flex items-center gap-2.5">
          <Bar value={row.progress.done} total={row.progress.total} tone="ok" className="!h-1 flex-1" />
          <span className="num text-caption text-ink-3">{row.progress.done}/{row.progress.total}</span>
        </div>
      </div>
    </li>
  );
}
