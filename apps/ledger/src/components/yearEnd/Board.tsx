// The step board: one column per step of the year-end, each client a card in the column of its next step. Cards
// turn amber as a deadline nears and red once it has passed. Drag a card to a later column (or press its tick) to
// mark the steps in between done; the client's panel has every step for anything finer.

import { useMemo, useState, type DragEvent } from 'react';
import { Check, CircleCheckBig, GripVertical } from 'lucide-react';
import { boardColumn, MILESTONES, stepsBefore, type MilestoneKey, type YearEndData } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { useToast } from '../../ui/toast';
import { Bar, dayMonth, daysText, FormPill, urgency } from './bits';
import type { Season, SeasonRow } from './useSeason';

type Col = MilestoneKey | 'done';

const TONE = {
  overdue: 'border-danger/50 bg-danger-soft/60',
  soon: 'border-warn/50 bg-warn-soft/60',
  later: 'border-line bg-surface',
} as const;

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
    for (const list of m.values()) list.sort((a, b) => (a.next?.daysLeft ?? 9999) - (b.next?.daysLeft ?? 9999) || a.client.name.localeCompare(b.client.name));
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
    <section aria-label="Step board" className="flex flex-col gap-2">
      <p className="text-[12px] text-ink-3">Each client sits at its next step. Drag a card to the right, or press its tick, to mark the steps in between done.</p>
      <div className="-mx-1 overflow-x-auto px-1 pb-2">
        <div className="flex min-w-max items-start gap-3">
          {columns.map((col) => {
            const list = byCol.get(col.key) ?? [];
            const def = MILESTONES.find((m) => m.key === col.key);
            const due = list[0]?.views.find((v) => v.key === col.key)?.due.date;
            return (
              <div key={col.key} role="group" aria-label={`${col.label}: ${list.length} client${list.length === 1 ? '' : 's'}`}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(col.key); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
                onDrop={(e) => drop(e, col.key)}
                className={cn('flex shrink-0 flex-col rounded-xl border bg-sunken/60 transition-colors', list.length ? 'w-[232px]' : 'w-[150px]', over === col.key ? 'border-accent bg-accent-soft/50' : 'border-transparent')}>
                <div className="flex items-baseline justify-between gap-2 px-3 pt-2.5 pb-2">
                  <h3 className="truncate text-[12.5px] font-semibold" lang="nb">{col.key === 'done' ? <span className="inline-flex items-center gap-1.5"><CircleCheckBig className="size-3.5 text-ok" />{col.label}</span> : col.label}</h3>
                  <span className="num shrink-0 text-[11px] text-ink-3">{def && due ? `${dayMonth(due)} · ` : ''}{list.length}</span>
                </div>
                <ul className="flex max-h-[max(420px,calc(100dvh-300px))] min-h-16 flex-col gap-1.5 overflow-y-auto px-1.5 pb-1.5">
                  {list.map((r) => <Card key={r.client.id} row={r} col={col.key} onOpen={() => onOpen(r)} onNext={() => r.next && void moveTo(r, nextCol(columns.map((c) => c.key), r.next.key))}
                    onDragStart={(e) => { e.dataTransfer.setData('text/x-ledger-client', r.client.id); e.dataTransfer.effectAllowed = 'move'; setDragging(r.client.id); }}
                    onDragEnd={() => { setDragging(null); setOver(null); }} dragging={dragging === r.client.id} />)}
                  {!list.length && <li className="px-2 py-3 text-center text-[11.5px] text-ink-3">None</li>}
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

function Card({ row, col, onOpen, onNext, onDragStart, onDragEnd, dragging }: {
  row: SeasonRow; col: Col; onOpen: () => void; onNext: () => void; onDragStart: (e: DragEvent) => void; onDragEnd: () => void; dragging: boolean;
}) {
  const v = row.next;
  const u = v ? urgency(v) : 'later';
  return (
    <li draggable={col !== 'done'} onDragStart={onDragStart} onDragEnd={onDragEnd}
      className={cn('group relative rounded-lg border px-2.5 py-2 shadow-soft transition-[opacity,transform]', TONE[u], col !== 'done' && 'cursor-grab active:cursor-grabbing', dragging && 'scale-[0.98] opacity-50')}>
      <div className="flex items-start gap-1.5">
        {col !== 'done' && <GripVertical aria-hidden className="mt-0.5 -ml-1 size-3.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />}
        <button onClick={onOpen} className="min-w-0 flex-1 text-left text-[12.5px] leading-snug font-medium hover:text-accent">
          <span className="line-clamp-2">{row.client.name}</span>
        </button>
        {v && (
          <button onClick={onNext} aria-label={`Mark ${v.label} done for ${row.client.name}`} title={`Mark “${v.def.short}” done`}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-ok-soft hover:text-ok focus-visible:text-ok">
            <Check className="size-3.5" strokeWidth={2.5} />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />
        {v ? (
          <span className={cn('num truncate text-[11.5px]', u === 'overdue' ? 'font-medium text-danger' : u === 'soon' ? 'font-medium text-warn' : 'text-ink-3')}>
            {dayMonth(v.due.date)} · {daysText(v.daysLeft)}
          </span>
        ) : <span className="text-[11.5px] text-ok">All steps done</span>}
      </div>
      <Bar done={row.progress.done} total={row.progress.total} className="mt-2" />
    </li>
  );
}
