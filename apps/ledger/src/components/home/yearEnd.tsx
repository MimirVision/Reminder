// Årsoppgjør on Home: how far the season has come, the next statutory deadline counting down, the few things that
// need you now, and how many clients are ready to start. Before the season is set up, it says when it starts and links to the page that sets it up.
import { CalendarCheck, CirclePlay } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays } from '../../lib/dates';
import { seasonFor } from '../../lib/yearEnd';
import { Link, useRoute } from '../../router';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Ring } from '../../ui/meter';
import { QuietLine } from '../../ui/states';
import { dayMonth } from '../yearEnd/bits';
import { describeFocus, FOCUS_TONE } from '../yearEnd/Matrix';
import { useSeason } from '../yearEnd/useSeason';
import { Frame, linkCls, rowCls } from './widgets';

export function YearEndWidget() {
  const { today, clientById, repo } = useStore();
  const { navigate } = useRoute();
  const season = useSeason(seasonFor(today));
  const { year, rows, summary, focus, queue } = season;
  const ready = queue.filter((q) => q.ready);
  const title = `Årsoppgjør ${year}`;
  if (!repo.yearEnd) return <Frame title={title}><QuietLine icon={CalendarCheck}>Available after the database update (Settings).</QuietLine></Frame>;
  if (!season.started) {
    return (
      <Frame title={title} padded>
        <div className="flex h-full flex-col items-start gap-2">
          <p className="text-body text-ink-2">The {year} season isn’t set up yet. Choose the clients, and Ledger lays out every deadline, the documents to ask for and a plan of the weeks.</p>
          <Button size="sm" className="mt-1" onClick={() => navigate('/year-end')}>Set up the season</Button>
        </div>
      </Frame>
    );
  }
  const steps = rows.reduce((a, r) => ({ done: a.done + r.progress.done, total: a.total + r.progress.total }), { done: 0, total: 0 });
  const share = steps.total ? Math.round((steps.done / steps.total) * 100) : 0;
  const finished = rows.filter((r) => r.progress.total > 0 && r.progress.done === r.progress.total).length;
  const late = rows.filter((r) => r.risk.level === 'late').length;
  const next = summary.filter((s) => s.def.kind === 'deadline' && s.open.length).sort((a, b) => a.open[0].due.localeCompare(b.open[0].due))[0];
  const days = next ? diffDays(next.open[0].due, today) : 0;
  const clientName = (id: string) => clientById.get(id)?.name ?? 'A client';
  return (
    <Frame title={title} count={`${finished}/${rows.length} finished`} action={<Link to="/year-end" className={linkCls}>Open</Link>}>
      <div className="flex items-center gap-4 px-[18px] py-4">
        <Ring value={steps.done} total={steps.total} size={64} stroke={7} label={`${share}% of the steps done`}>
          <span className="num text-title font-semibold">{share}%</span>
        </Ring>
        <div className="min-w-0 flex-1">
          {next ? (
            <Link to="/year-end?tab=deadlines" className="group block">
              <span className="block truncate text-small text-ink-3">Next: <span className="font-medium text-ink-2 group-hover:text-accent" lang="nb">{next.def.short}</span></span>
              <span className={cn('num mt-0.5 block text-heading leading-tight font-semibold tracking-[-0.015em]', days < 0 ? 'text-danger' : days <= 21 && 'text-warn')}>
                {days === 0 ? 'Today' : days < 0 ? `${-days} days late` : `${days} day${days === 1 ? '' : 's'}`}
              </span>
              <span className="num mt-0.5 block truncate text-small text-ink-3">{dayMonth(next.open[0].due)}, {next.total - next.done} of {next.total} left{late > 0 && <span className="font-medium text-danger"> · {late} late</span>}</span>
            </Link>
          ) : <p className="text-small text-ink-2">Every statutory deadline is done.</p>}
        </div>
      </div>
      {(focus.length > 0 || ready.length > 0) && (
        <ul className="divide-y divide-line/70 border-t border-line">
          {focus.slice(0, 4).map((f, i) => {
            const l = describeFocus(f, clientName);
            const to = f.clientIds.length === 1 && f.kind !== 'request' && f.kind !== 'remind' ? `/year-end?client=${f.clientIds[0]}` : f.kind === 'plan' ? '/year-end?tab=plan' : '/year-end?tab=documents';
            return (
              <li key={`${f.kind}-${f.key ?? ''}-${i}`}>
                <Link to={to} className={rowCls}>
                  <l.icon className={cn('size-4 shrink-0', FOCUS_TONE[l.tone])} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-body">{l.title}</span>
                  {(f.kind === 'overdue' || f.kind === 'due' || f.kind === 'remind') && <span className={cn('num shrink-0 text-small', l.tone === 'danger' ? 'text-danger' : 'text-ink-3')}>{f.kind === 'due' ? l.sub.replace(/^Due /, '') : `${f.days}d late`}</span>}
                </Link>
              </li>
            );
          })}
          {ready.length > 0 && (
            <li>
              <Link to="/year-end" className={rowCls}>
                <CirclePlay className="size-4 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-body">{ready.length} ready to start</span>
                <span className="min-w-0 truncate text-small text-ink-3">{clientName(ready[0].clientId)}</span>
              </Link>
            </li>
          )}
        </ul>
      )}
    </Frame>
  );
}
