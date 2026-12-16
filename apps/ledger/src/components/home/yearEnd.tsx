// Årsoppgjør on Home: how far the season has come, the next statutory deadline counting down, the few things that
// need you now, and how many clients are ready to start. Before the season is set up, it says when it starts and links to the page that sets it up.
import { AlarmClock, ArrowRight, CalendarCheck, CirclePlay } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays } from '../../lib/dates';
import { seasonFor } from '../../lib/yearEnd';
import { Link, useRoute } from '../../router';
import { cn } from '../../ui/cn';
import { QuietLine } from '../../ui/states';
import { dayMonth, ProgressRing } from '../yearEnd/bits';
import { describeFocus, FOCUS_TONE } from '../yearEnd/Matrix';
import { useSeason } from '../yearEnd/useSeason';
import { Frame } from './widgets';

const linkCls = 'text-[12.5px] text-accent hover:underline';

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
          <p className="text-[13px] text-ink-2">The {year} season isn’t set up yet. Choose the clients, and Ledger lays out every deadline, the documents to ask for and a plan of the weeks.</p>
          <Link to="/year-end" className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-medium text-on-accent hover:bg-accent-hover">
            Set up the season <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </Frame>
    );
  }
  const steps = rows.reduce((a, r) => ({ done: a.done + r.progress.done, total: a.total + r.progress.total }), { done: 0, total: 0 });
  const finished = rows.filter((r) => r.progress.total > 0 && r.progress.done === r.progress.total).length;
  const late = rows.filter((r) => r.risk.level === 'late').length;
  const next = summary.filter((s) => s.def.kind === 'deadline' && s.open.length).sort((a, b) => a.open[0].due.localeCompare(b.open[0].due))[0];
  const days = next ? diffDays(next.open[0].due, today) : 0;
  const clientName = (id: string) => clientById.get(id)?.name ?? 'A client';
  const open = (to: string) => navigate(to);
  return (
    <Frame title={title} count={`${finished}/${rows.length} finished`} action={<Link to="/year-end" className={linkCls}>Open</Link>}>
      <div className="flex flex-col gap-3 px-[18px] py-3.5">
        <div className="flex items-center gap-4">
          <ProgressRing ratio={steps.total ? steps.done / steps.total : 0} size={64} stroke={7}>
            <span className="num text-[14px] font-semibold">{steps.total ? Math.round((steps.done / steps.total) * 100) : 0}%</span>
          </ProgressRing>
          <div className="min-w-0 flex-1 text-[12.5px]">
            {next ? (
              <button onClick={() => open('/year-end')} className="block w-full text-left">
                <span className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-ink-3 uppercase">
                  <AlarmClock className={cn('size-3.5', days < 0 ? 'text-danger' : days <= 21 ? 'text-warn' : '')} /> Next: {next.def.short}
                </span>
                <span className={cn('num block text-[18px] leading-tight font-semibold', days < 0 && 'text-danger')}>
                  {days === 0 ? 'Today' : days < 0 ? `${-days} days late` : `${days} days`}
                </span>
                <span className="num text-ink-3">{dayMonth(next.open[0].due)} · {next.total - next.done} of {next.total} left</span>
              </button>
            ) : <span className="text-ink-2">Every statutory deadline is done.</span>}
            {late > 0 && <span className="mt-1 block font-medium text-danger">{late} client{late === 1 ? '' : 's'} late</span>}
          </div>
        </div>
        {focus.length > 0 && (
          <ul className="-mx-2 flex flex-col">
            {focus.slice(0, 4).map((f, i) => {
              const l = describeFocus(f, clientName);
              const to = f.clientIds.length === 1 && f.kind !== 'request' && f.kind !== 'remind' ? `/year-end?client=${f.clientIds[0]}` : f.kind === 'plan' ? '/year-end?tab=plan' : '/year-end?tab=documents';
              return (
                <li key={`${f.kind}-${f.key ?? ''}-${i}`}>
                  <Link to={to} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-hover/70">
                    <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-md', FOCUS_TONE[l.tone])}><l.icon className="size-3.5" /></span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{l.title}</span>
                    {(f.kind === 'overdue' || f.kind === 'due' || f.kind === 'remind') && <span className="num shrink-0 text-[11.5px] text-ink-3">{f.kind === 'overdue' ? `${f.days}d late` : f.kind === 'remind' ? `${f.days}d late` : l.sub.replace(/^Due /, '')}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {ready.length > 0 && (
          <Link to="/year-end" className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-hover/70">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-ink"><CirclePlay className="size-3.5" /></span>
            <span className="min-w-0 flex-1 truncate text-[12.5px]">{ready.length} ready to start · next: {clientName(ready[0].clientId)}</span>
          </Link>
        )}
      </div>
    </Frame>
  );
}
