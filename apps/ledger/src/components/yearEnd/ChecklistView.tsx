// The year-end checklist across the clients: each client's five phases as a heat map, darker the more is ticked, and
// the items most often left open. One hue, light to dark, with the numbers in each cell so colour is never alone.
import { useMemo, useState } from 'react';
import { Check, ChevronRight, CircleCheckBig, SearchX } from 'lucide-react';
import { checklistMatrix, mostOpen, type ChecklistCell } from '../../lib/yearEndStats';
import { PHASES, PHASE_KEYS } from '../../lib/yearEnd';
import { ClientAvatar } from '../../ui/avatar';
import { cn } from '../../ui/cn';
import { SearchInput, Segmented } from '../../ui/field';
import { Bar } from '../../ui/meter';
import { EmptyState, QuietLine } from '../../ui/states';
import { Panel, pct } from './bits';
import { ClientChip } from './Overview';
import type { Season } from './useSeason';
import { compareNames } from '../../lib/names';

/** A cell's fill: the ok green, mixed into the surface by how much is ticked. Nothing ticked is a plain, empty cell. */
const fill = (c: ChecklistCell) => (!c.total ? 'transparent' : c.done ? `color-mix(in srgb, var(--c-ok) ${Math.round(8 + (c.done / c.total) * 34)}%, var(--c-surface))` : 'var(--c-sunken)');

/** On a phone the names stay at the edge while the phases scroll under them. */
const STICK = 'max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-surface max-md:!pl-[15px]';

export function ChecklistView({ season, clientName, onOpen }: { season: Season; clientName: (id: string) => string; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'least' | 'name'>('least');
  const matrix = useMemo(() => checklistMatrix(season.rows.map((r) => ({ clientId: r.client.id, data: r.data }))), [season.rows]);
  const open = useMemo(() => mostOpen(season.rows.map((r) => ({ clientId: r.client.id, data: r.data })), 10), [season.rows]);
  const shown = useMemo(() => matrix
    .filter((m) => !q || clientName(m.clientId).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === 'least' ? (a.total ? a.done / a.total : 1) - (b.total ? b.done / b.total : 1) : 0) || compareNames(clientName(a.clientId), clientName(b.clientId))),
  [matrix, q, sort, clientName]);
  const totals = PHASE_KEYS.map((p) => matrix.reduce((t, m) => ({ done: t.done + m.phases[p].done, total: t.total + m.phases[p].total }), { done: 0, total: 0 }));
  const all = matrix.reduce((t, m) => ({ done: t.done + m.done, total: t.total + m.total }), { done: 0, total: 0 });
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 animate-rise-in min-[1700px]:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="Checklist by phase" flush
        sub={<><span className="num">{all.done} of {all.total}</span> items ticked across {matrix.length} clients. The greener a cell, the further it is.</>}
        actions={<>
          <SearchInput value={q} onChange={setQ} label="Find a client" className="min-w-0 flex-1 sm:w-48" />
          <Segmented label="Order" value={sort} onChange={setSort} options={[{ value: 'least', label: 'Least done' }, { value: 'name', label: 'Name' }]} />
        </>}>
        {shown.length ? (
          <div className="relative overflow-x-auto pt-2 pb-3 md:px-[15px]">
            <table className="w-full min-w-[700px] border-separate border-spacing-[3px] md:min-w-[800px]">
              <thead>
                <tr>
                  <th className={cn(STICK, 'pb-1.5 pl-1 text-left align-bottom text-caption font-medium text-ink-3')}>Client</th>
                  {PHASES.map((p) => (
                    <th key={p.key} className="w-[14.5%] px-1 pb-1.5 text-center align-bottom">
                      <span className="block text-caption leading-tight font-medium text-ink-2" lang="nb">{p.label}</span>
                      <span className="block text-micro font-normal text-ink-3">{p.hint}</span>
                    </th>
                  ))}
                  <th className="w-[112px] pr-1 pb-1.5 text-right align-bottom text-caption font-medium text-ink-3">All</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.clientId}>
                    <td className={cn(STICK, 'pr-2 pl-1 max-md:max-w-[132px] md:max-w-[220px]')}>
                      <button onClick={() => onOpen(m.clientId)} className="flex w-full items-center gap-2.5 text-left hover:text-accent">
                        <ClientAvatar id={m.clientId} name={clientName(m.clientId)} className="max-md:hidden" />
                        <span className="min-w-0 truncate text-small font-medium">{clientName(m.clientId)}</span>
                      </button>
                    </td>
                    {PHASE_KEYS.map((p) => {
                      const c = m.phases[p];
                      const full = c.total > 0 && c.done === c.total;
                      return (
                        <td key={p} className="p-0">
                          <button onClick={() => onOpen(m.clientId)} disabled={!c.total}
                            aria-label={`${clientName(m.clientId)}, ${PHASES.find((x) => x.key === p)!.label}: ${c.total ? `${c.done} of ${c.total} ticked` : 'nothing applies'}`}
                            className={cn('num flex h-9 w-full items-center justify-center gap-1 rounded-md text-small transition-[box-shadow] hover:shadow-[inset_0_0_0_1.5px_var(--c-control)] disabled:cursor-default disabled:hover:shadow-none',
                              c.done ? 'font-medium text-ink' : 'text-ink-3')}
                            style={{ background: fill(c) }}>
                            {!c.total ? '—' : full ? <><Check className="size-3.5 text-ok" strokeWidth={3} /> {c.total}</> : `${c.done}/${c.total}`}
                          </button>
                        </td>
                      );
                    })}
                    <td className="pr-1 pl-3">
                      <span className="flex items-center gap-2"><Bar value={m.done} total={m.total} tone="ok" className="!h-1 flex-1" /><span className="num w-8 shrink-0 text-right text-caption text-ink-3">{pct(m.total ? m.done / m.total : 0)}</span></span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className={cn(STICK, 'pt-2 pl-1 text-small font-medium text-ink-2')}>All clients</td>
                  {totals.map((t, i) => <td key={PHASE_KEYS[i]} className="num pt-2 text-center text-small"><span className="font-semibold">{pct(t.total ? t.done / t.total : 0)}</span> <span className="text-caption text-ink-3">{t.done}/{t.total}</span></td>)}
                  <td className="num pt-2 pr-1 text-right text-small font-semibold">{pct(all.total ? all.done / all.total : 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : <EmptyState compact icon={SearchX} title="No clients here" body="Nothing matches that name." />}
      </Panel>

      <Panel title="Most often open" sub="The standard items the most clients still have left. Press one to see who." flush className="@container">
        {open.length ? (
          <ol className="grid grid-cols-[minmax(0,1fr)] py-1.5 @3xl:grid-cols-2">
            {open.map((item) => {
              const on = expanded === item.id;
              return (
                <li key={item.id}>
                  <button onClick={() => setExpanded(on ? null : item.id)} aria-expanded={on} className="flex w-full items-start gap-2.5 px-[18px] py-2 text-left transition-colors hover:bg-hover/60 focus-visible:-outline-offset-2">
                    <ChevronRight aria-hidden className={cn('mt-0.5 size-4 shrink-0 text-ink-3 transition-transform', on && 'rotate-90')} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-body leading-snug" lang="nb">{item.text}</span>
                        <span className="num shrink-0 text-small font-medium">{item.open.length}<span className="font-normal text-ink-3"> of {item.of}</span></span>
                      </span>
                      <span className="mt-1 flex items-center gap-3">
                        <span className="w-36 shrink-0 truncate text-caption text-ink-3" lang="nb">{PHASES.find((p) => p.key === item.phase)!.label}</span>
                        <Bar value={item.open.length} total={item.of} tone="warn" className="!h-1 flex-1" />
                      </span>
                    </span>
                  </button>
                  {on && (
                    <ul className="flex flex-wrap gap-1.5 px-[18px] pt-1 pb-3 pl-[44px] animate-fade-in">
                      {item.open.map((id) => <li key={id}><ClientChip name={clientName(id)} onClick={() => onOpen(id)} /></li>)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        ) : <QuietLine icon={CircleCheckBig} good>Every item is ticked for every client.</QuietLine>}
      </Panel>
    </div>
  );
}
