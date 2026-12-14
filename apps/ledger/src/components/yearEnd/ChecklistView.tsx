// The year-end checklist across the clients: each client's five phases as a heat map, darker the more is ticked, and
// the items most often left open. One hue, light to dark, with the numbers in each cell so colour is never alone.
import { useMemo, useState } from 'react';
import { Check, ListChecks, ListX, Search } from 'lucide-react';
import { checklistMatrix, mostOpen, type ChecklistCell } from '../../lib/yearEndStats';
import { PHASES, PHASE_KEYS } from '../../lib/yearEnd';
import { cn } from '../../ui/cn';
import { Input } from '../../ui/field';
import { Bar, Panel, pct } from './bits';
import type { Season } from './useSeason';

/** A cell's fill: the ok green, mixed into the surface by how much is ticked. */
const fill = (c: ChecklistCell) => (c.total ? `color-mix(in srgb, var(--c-ok) ${Math.round(6 + (c.done / c.total) * 46)}%, var(--c-surface))` : 'transparent');

export function ChecklistView({ season, clientName, onOpen }: { season: Season; clientName: (id: string) => string; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'least' | 'name'>('least');
  const matrix = useMemo(() => checklistMatrix(season.rows.map((r) => ({ clientId: r.client.id, data: r.data }))), [season.rows]);
  const open = useMemo(() => mostOpen(season.rows.map((r) => ({ clientId: r.client.id, data: r.data })), 10), [season.rows]);
  const shown = useMemo(() => matrix
    .filter((m) => !q || clientName(m.clientId).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === 'least' ? (a.total ? a.done / a.total : 1) - (b.total ? b.done / b.total : 1) : 0) || clientName(a.clientId).localeCompare(clientName(b.clientId))),
  [matrix, q, sort, clientName]);
  const totals = PHASE_KEYS.map((p) => matrix.reduce((t, m) => ({ done: t.done + m.phases[p].done, total: t.total + m.phases[p].total }), { done: 0, total: 0 }));
  const all = matrix.reduce((t, m) => ({ done: t.done + m.done, total: t.total + m.total }), { done: 0, total: 0 });
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 animate-rise-in min-[1700px]:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="Checklist by phase" icon={ListChecks} label="Checklist by phase" bodyClass="px-0 pb-0"
        sub={<><span className="num">{all.done}</span> of <span className="num">{all.total}</span> items ticked across {matrix.length} clients · darker is further</>}
        actions={(
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-ink-3" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a client" aria-label="Find a client" className="h-7 w-40 pl-7 text-[12.5px]" />
            </div>
            <div role="radiogroup" aria-label="Order" className="flex rounded-lg bg-sunken p-0.5 text-[11.5px] font-medium">
              {([['least', 'Least done'], ['name', 'Name']] as const).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={sort === v} onClick={() => setSort(v)} className={cn('h-6 rounded-md px-2 transition-colors', sort === v ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink')}>{l}</button>
              ))}
            </div>
          </div>
        )}>
        <div className="overflow-x-auto px-4">
          <table className="w-full min-w-[760px] border-separate border-spacing-[3px]">
            <thead>
              <tr>
                <th className="pb-1 text-left text-[11.5px] font-medium text-ink-3">Client</th>
                {PHASES.map((p) => (
                  <th key={p.key} className="w-[15%] px-1 pb-1 text-center align-bottom">
                    <span className="block text-[11.5px] leading-tight font-medium text-ink-2" lang="nb">{p.label}</span>
                    <span className="block text-[10.5px] font-normal text-ink-3">{p.hint}</span>
                  </th>
                ))}
                <th className="w-[110px] pb-1 text-right text-[11.5px] font-medium text-ink-3">All</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.clientId}>
                  <td className="max-w-[220px] pr-2"><button onClick={() => onOpen(m.clientId)} className="block w-full truncate text-left text-[12.5px] font-medium hover:text-accent">{clientName(m.clientId)}</button></td>
                  {PHASE_KEYS.map((p) => {
                    const c = m.phases[p];
                    const full = c.total > 0 && c.done === c.total;
                    return (
                      <td key={p} className="p-0">
                        <button onClick={() => onOpen(m.clientId)} disabled={!c.total}
                          aria-label={`${clientName(m.clientId)}, ${PHASES.find((x) => x.key === p)!.label}: ${c.total ? `${c.done} of ${c.total} ticked` : 'nothing applies'}`}
                          className={cn('num flex h-9 w-full items-center justify-center gap-1 rounded-md text-[11.5px] transition-[filter,box-shadow] hover:shadow-[inset_0_0_0_1.5px_var(--c-ink-3)] disabled:cursor-default disabled:hover:shadow-none',
                            c.total ? 'text-ink' : 'text-ink-3/60')}
                          style={{ background: fill(c) }}>
                          {!c.total ? '—' : full ? <><Check className="size-3.5 text-ok" strokeWidth={3} /> {c.total}</> : `${c.done}/${c.total}`}
                        </button>
                      </td>
                    );
                  })}
                  <td className="pl-3">
                    <span className="flex items-center gap-2"><Bar done={m.done} total={m.total} className="flex-1" /><span className="num w-9 shrink-0 text-right text-[11.5px] text-ink-3">{pct(m.total ? m.done / m.total : 0)}</span></span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="pt-2 text-[11.5px] font-medium text-ink-3">All clients</td>
                {totals.map((t, i) => <td key={PHASE_KEYS[i]} className="num pt-2 text-center text-[11.5px] text-ink-2"><span className="font-semibold text-ink">{pct(t.total ? t.done / t.total : 0)}</span> <span className="text-ink-3">· {t.done}/{t.total}</span></td>)}
                <td className="num pt-2 text-right text-[11.5px] font-semibold">{pct(all.total ? all.done / all.total : 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="flex items-center gap-2 px-5 pt-2 pb-4 text-[11px] text-ink-3" aria-hidden>
          None ticked
          <span className="h-2.5 w-28 rounded-full" style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--c-ok) 6%, var(--c-surface)), color-mix(in srgb, var(--c-ok) 52%, var(--c-surface)))' }} />
          All ticked
        </div>
      </Panel>

      <Panel title="Most often open" icon={ListX} sub="The standard items the most clients still have left" className="@container">
        {open.length ? (
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-3 @2xl:grid-cols-2">
            {open.map((item) => (
              <li key={item.id}>
                <button onClick={() => setExpanded(expanded === item.id ? null : item.id)} aria-expanded={expanded === item.id} className="w-full text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[12.5px] leading-snug" lang="nb">{item.text}</span>
                    <span className="num shrink-0 text-[12px] font-semibold">{item.open.length}<span className="font-normal text-ink-3">/{item.of}</span></span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-ink-3" lang="nb">{PHASES.find((p) => p.key === item.phase)!.label}</span>
                  <Bar done={item.open.length} total={item.of} tone="warn" className="mt-1.5" />
                </button>
                {expanded === item.id && (
                  <ul className="mt-2 flex flex-wrap gap-1.5 animate-fade-in">
                    {item.open.map((id) => (
                      <li key={id}><button onClick={() => onOpen(id)} className="inline-flex h-6 items-center rounded-full border border-line px-2 text-[11.5px] hover:border-line-strong hover:text-accent"><span className="max-w-[150px] truncate">{clientName(id)}</span></button></li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        ) : <p className="text-[12.5px] text-ink-2">Every item is ticked for every client.</p>}
      </Panel>
    </div>
  );
}
