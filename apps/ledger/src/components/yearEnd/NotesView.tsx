// The season's notes in one place: what last year said to remember, this season's notes, and what to carry to next
// year. Each note opens its client, where it is written.
import { useMemo, useState } from 'react';
import { History, NotebookPen, Search, Send } from 'lucide-react';
import { cn } from '../../ui/cn';
import { Input } from '../../ui/field';
import { FormPill, Panel } from './bits';
import type { Season, SeasonRow } from './useSeason';

type Note = { row: SeasonRow; text: string };

export function NotesView({ season, onOpen }: { season: Season; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const match = (n: Note) => !q || `${n.row.client.name}\n${n.text}`.toLowerCase().includes(q.toLowerCase());
  const cols = useMemo(() => {
    const pick = (f: (r: SeasonRow) => string | undefined) => season.rows.flatMap((row) => { const text = f(row)?.trim(); return text ? [{ row, text }] : []; });
    return [
      { id: 'last', title: 'From last year', icon: History, sub: 'What last season said to remember this time', notes: pick((r) => r.prev?.data.nextYear), empty: 'No notes were carried from last season.' },
      { id: 'now', title: 'This season', icon: NotebookPen, sub: 'Notes on this year-end', notes: pick((r) => r.data.notes), empty: 'No notes yet. Write them in a client’s year-end.' },
      { id: 'next', title: 'For next year', icon: Send, sub: 'Carried to next season when it is set up', notes: pick((r) => r.data.nextYear), empty: 'Nothing to carry yet. “Husk til neste år” in a client’s year-end shows here.' },
    ];
  }, [season.rows]);

  return (
    <div className="flex flex-col gap-4 animate-rise-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink-3">{cols.reduce((n, c) => n + c.notes.length, 0)} notes across {season.rows.length} clients. Open a client to write or change one.</p>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the notes" aria-label="Search the notes" className="h-8 w-60 pl-8 text-[12.5px]" />
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-3">
        {cols.map((c) => {
          const notes = c.notes.filter(match);
          return (
            <Panel key={c.id} label={c.title} title={<span className="flex items-center gap-2">{c.title}<span className="num rounded-full bg-sunken px-1.5 text-[11px] font-medium text-ink-2">{notes.length}</span></span>} icon={c.icon} sub={c.sub}>
              {notes.length ? (
                <ul className="flex flex-col gap-2">
                  {notes.map((n) => (
                    <li key={n.row.client.id}>
                      <button onClick={() => onOpen(n.row.client.id)} className="group w-full rounded-xl border border-line bg-surface p-3 text-left transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-soft">
                        <span className="flex items-center gap-1.5">
                          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold group-hover:text-accent">{n.row.client.name}</span>
                          <FormPill form={n.row.data.profile.form} />
                        </span>
                        <span className={cn('mt-1.5 block text-[12.5px] leading-relaxed whitespace-pre-wrap text-ink-2', 'line-clamp-6')} lang="nb">{n.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[12.5px] text-ink-3">{q ? 'Nothing matches.' : c.empty}</p>}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
