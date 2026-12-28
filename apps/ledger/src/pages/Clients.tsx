import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Building2, Plus, SearchX } from 'lucide-react';
import { Page } from '../components/Shell';
import { ClientDialog } from '../components/TaskForms';
import { useStore } from '../data/store';
import { diffDays } from '../lib/dates';
import { formatDue } from '../lib/format';
import { compareNames } from '../lib/names';
import { isOpen, type Client } from '../lib/types';
import { Link, useRoute } from '../router';
import { ClientAvatar } from '../ui/avatar';
import { Pill } from '../ui/badges';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Checkbox, SearchInput } from '../ui/field';
import { EmptyState } from '../ui/states';

type Sort = 'name' | 'open' | 'overdue' | 'next';

export interface ClientStats { open: number; overdue: number; next: string | null; /** What is due then. */ nextTitle: string; schedules: number }

export function useClientStats(): Map<string, ClientStats> {
  const { snap, today } = useStore();
  return useMemo(() => {
    const m = new Map<string, ClientStats>(snap.clients.map((c) => [c.id, { open: 0, overdue: 0, next: null, nextTitle: '', schedules: 0 }]));
    for (const o of snap.occurrences) {
      const s = m.get(o.clientId);
      if (!s || !isOpen(o.status)) continue;
      s.open++;
      if (o.dueDate < today) s.overdue++;
      else if (!s.next || o.dueDate < s.next) { s.next = o.dueDate; s.nextTitle = o.title; }
    }
    for (const sc of snap.schedules) { const s = m.get(sc.clientId); if (s && sc.status !== 'ended') s.schedules++; }
    return m;
  }, [snap.clients, snap.occurrences, snap.schedules, today]);
}

export function Clients() {
  const { snap, today } = useStore();
  const stats = useClientStats();
  const { navigate } = useRoute();
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState<{ key: Sort; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const [creating, setCreating] = useState(false);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = snap.clients.filter((c) => (archived || c.status === 'active') && (!s || `${c.name} ${c.reference ?? ''}`.toLowerCase().includes(s)));
    const val = (c: Client) => {
      const st = stats.get(c.id)!;
      return sort.key === 'open' ? st.open : sort.key === 'overdue' ? st.overdue : sort.key === 'next' ? st.next ?? '9999' : 0;
    };
    return list.sort((a, b) => {
      const x = val(a), y = val(b);
      return x === y ? compareNames(a.name, b.name) * (sort.key === 'name' ? sort.dir : 1) : (x < y ? -1 : 1) * sort.dir;
    });
  }, [snap.clients, q, archived, sort, stats]);

  const header = (key: Sort, label: string, cls = '') => (
    <th className={cn('pr-3 font-medium', cls)} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className={cn('inline-flex items-center gap-1 hover:text-ink', cls.includes('text-right') && 'flex-row-reverse', sort.key === key && 'text-ink')}
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : key === 'name' || key === 'next' ? 1 : -1 }))}>
        {label}{sort.key === key && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  );
  const archivedCount = snap.clients.filter((c) => c.status === 'archived').length;

  return (
    <Page title="Clients" actions={<Button onClick={() => setCreating(true)}><Plus /> New client</Button>}>
      <div className="mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <SearchInput value={q} onChange={setQ} label="Search clients" placeholder="Search by name or reference" className="w-full sm:w-72" />
        {archivedCount > 0 && <Checkbox checked={archived} onChange={setArchived} label={`Show archived (${archivedCount})`} />}
        <span className="num ml-auto text-small text-ink-3">{rows.length} client{rows.length === 1 ? '' : 's'}</span>
      </div>
      <Card className="@container">
        {rows.length ? (
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr className="sticky top-[52px] z-10 h-9 border-b border-line text-left text-caption text-ink-3 [&>th]:bg-surface">
                {header('name', 'Client', 'pl-[18px]')}
                {header('open', 'Open', 'w-14 text-right sm:w-16')}
                {header('overdue', 'Overdue', 'w-18 text-right sm:w-22')}
                {header('next', 'Next deadline', 'col-sm w-[38%] pl-8')}
                <th className="col-wide w-24 pr-[18px] text-right font-medium">Schedules</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const st = stats.get(c.id)!;
                return (
                  <tr key={c.id} className="h-(--row-h) cursor-default border-b border-line/70 last:border-b-0 hover:bg-hover/70" onClick={() => navigate(`/clients/${c.id}`)}>
                    <td className="max-w-0 pr-3 pl-[18px]">
                      <div className="flex items-center gap-2.5">
                        <ClientAvatar id={c.id} name={c.name} className={cn(c.status === 'archived' && 'opacity-50')} />
                        <Link to={`/clients/${c.id}`} className="truncate text-body font-medium hover:text-accent" onClick={(e) => e.stopPropagation()}>{c.name}</Link>
                        {c.reference && <span className="num shrink-0 text-small text-ink-3 @max-[60rem]:hidden">{c.reference}</span>}
                        {c.status === 'archived' && <Pill>Archived</Pill>}
                      </div>
                    </td>
                    <td className={cn('num pr-3 text-right text-body', st.open ? 'text-ink' : 'text-ink-3')}>{st.open}</td>
                    {/* Only what is late is written: a column of zeros would hide it. */}
                    <td className="num pr-3 text-right text-body">{st.overdue ? <span className="font-medium text-danger">{st.overdue}</span> : <span className="sr-only">0</span>}</td>
                    <td className="col-sm max-w-0 pr-3 pl-8 text-small">
                      {st.next ? (
                        <span className="flex items-baseline gap-2.5">
                          <span className={cn('num w-[74px] shrink-0', diffDays(st.next, today) <= 0 ? 'font-medium text-accent-ink' : 'text-ink-2')}>{formatDue(st.next, today)}</span>
                          <span className="truncate text-ink-3">{st.nextTitle}</span>
                        </span>
                      ) : <span className="text-ink-3">Nothing coming up</span>}
                    </td>
                    <td className={cn('num col-wide pr-[18px] text-right text-small', st.schedules ? 'text-ink-2' : 'text-ink-3')}>{st.schedules}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <EmptyState icon={q ? SearchX : Building2} title={q ? 'No clients match' : 'No clients yet'} body={q ? 'Try another name or reference.' : 'Add your first client, then set up the recurring work you do for them.'}
            action={!q && <Button variant="primary" onClick={() => setCreating(true)}><Plus /> New client</Button>} />
        )}
      </Card>
      <ClientDialog open={creating} onOpenChange={setCreating} onSaved={(c) => navigate(`/clients/${c.id}`)} />
    </Page>
  );
}
