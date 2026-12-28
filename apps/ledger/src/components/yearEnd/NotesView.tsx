// The season's notes in one place: what last year said to remember, this season's notes, and what to carry to next
// year. Each note opens its client, where it is written.
import { useMemo, useState } from 'react';
import { SearchX, StickyNote } from 'lucide-react';
import { ClientAvatar } from '../../ui/avatar';
import { SearchInput } from '../../ui/field';
import { QuietLine } from '../../ui/states';
import { Panel } from './bits';
import type { Season, SeasonRow } from './useSeason';

type Note = { row: SeasonRow; text: string };

export function NotesView({ season, onOpen }: { season: Season; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const match = (n: Note) => !q || `${n.row.client.name}\n${n.text}`.toLowerCase().includes(q.toLowerCase());
  const cols = useMemo(() => {
    const pick = (f: (r: SeasonRow) => string | undefined) => season.rows.flatMap((row) => { const text = f(row)?.trim(); return text ? [{ row, text }] : []; });
    return [
      { id: 'last', title: 'From last year', sub: 'What last season said to remember this time', notes: pick((r) => r.prev?.data.nextYear), empty: 'No notes were carried from last season.' },
      { id: 'now', title: 'This season', sub: 'Notes on this year-end', notes: pick((r) => r.data.notes), empty: 'No notes yet. Write them in a client’s year-end.' },
      { id: 'next', title: 'For next year', sub: 'Carried to next season when it is set up', notes: pick((r) => r.data.nextYear), empty: 'Nothing to carry yet. What you write under “Husk til neste år” in a client’s year-end shows here.' },
    ];
  }, [season.rows]);
  const total = cols.reduce((n, c) => n + c.notes.length, 0);

  return (
    <div className="flex flex-col gap-3 animate-rise-in">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <SearchInput value={q} onChange={setQ} label="Search the notes" className="w-full sm:w-72" />
        <span className="num text-small text-ink-3 sm:ml-auto">{total} note{total === 1 ? '' : 's'}. Open a client to write or change one.</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-3">
        {cols.map((c) => {
          const notes = c.notes.filter(match);
          return (
            <Panel key={c.id} title={c.title} count={notes.length || undefined} sub={c.sub} flush>
              {notes.length ? (
                <ul className="divide-y divide-line/70">
                  {notes.map((n) => (
                    <li key={n.row.client.id}>
                      <button onClick={() => onOpen(n.row.client.id)} className="group flex w-full gap-3 px-[18px] py-3 text-left transition-colors hover:bg-hover/60 focus-visible:-outline-offset-2">
                        <ClientAvatar id={n.row.client.id} name={n.row.client.name} />
                        <span className="min-w-0 flex-1 pt-px">
                          <span className="block truncate text-body font-medium group-hover:text-accent">{n.row.client.name}</span>
                          <span className="mt-0.5 line-clamp-6 text-small leading-relaxed whitespace-pre-wrap text-ink-2" lang="nb">{n.text}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <QuietLine icon={q ? SearchX : StickyNote}>{q ? 'Nothing matches.' : c.empty}</QuietLine>}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
