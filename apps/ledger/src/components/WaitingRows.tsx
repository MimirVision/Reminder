// Tasks waiting on a client: who, what, and for how long. The same rows on Home and in the weekly review.
import { useStore } from '../data/store';
import { addDays, diffDays } from '../lib/dates';
import { formatDate, formatDue } from '../lib/format';
import { waitedDays } from '../lib/review';
import type { Occurrence } from '../lib/types';
import { ClientAvatar } from '../ui/avatar';
import { cn } from '../ui/cn';
import { useUI } from './ui-state';

export function WaitingRows({ tasks }: { tasks: Occurrence[] }) {
  const { today, clientById } = useStore();
  const ui = useUI();
  return (
    <ul className="divide-y divide-line/70">
      {tasks.map((t) => {
        const late = diffDays(today, t.dueDate);
        const waited = waitedDays(t, today);
        const c = clientById.get(t.clientId);
        return (
          <li key={t.id}>
            <button onClick={() => ui.openTask(t.id)} className="flex w-full items-center gap-3 px-[18px] py-2 text-left transition-colors hover:bg-hover/70">
              {c && <ClientAvatar id={c.id} name={c.name} />}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-medium">{t.title}</span>
                <span className="truncate text-small text-ink-3">{c?.name}</span>
              </span>
              <span className="num flex shrink-0 flex-col items-end">
                {waited !== null && <span className={cn('text-small', waited >= 7 ? 'text-warn' : 'text-ink-2')} title={`Waiting since ${formatDate(addDays(today, -waited))}`}>{waited === 0 ? 'since today' : `${waited} day${waited === 1 ? '' : 's'}`}</span>}
                <span className={cn('text-caption', late > 0 ? 'text-danger' : 'text-ink-3')} title={`Due ${formatDate(t.dueDate)}`}>{late > 0 ? `${late}d late` : `due ${formatDue(t.dueDate, today).replace(/^To/, 'to')}`}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
