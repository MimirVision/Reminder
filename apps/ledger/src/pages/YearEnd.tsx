// Årsoppgjør: the whole Norwegian year-end season on one page. Set it up once (who is in, and what each client is),
// then follow it in tabs: an overview of how far it has come and what needs you now, every client against every step,
// the deadlines in date order, a board, a plan of the weeks, the checklist across clients, the documents to collect,
// the notes, risk and capacity, and how the season compares with last year.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, Building2, CalendarRange, ChartScatter, ClipboardList, Columns3, MonitorPlay, Download, FileText, LayoutGrid, ListChecks, ListPlus, Mail, MoreHorizontal, NotebookPen, Printer, Settings2, TrendingUp, UserPlus, Users, Wand2 } from 'lucide-react';
import { Page } from '../components/Shell';
import { Board } from '../components/yearEnd/Board';
import { BrregCheckDialog } from '../components/yearEnd/BrregCheck';
import { CapacityChart, RiskChart } from '../components/yearEnd/Charts';
import { ChecklistView } from '../components/yearEnd/ChecklistView';
import { ClientSeasonSheet } from '../components/yearEnd/ClientSeason';
import { AddClientsDialog, CreateTasksDialog, SeasonSettingsDialog } from '../components/yearEnd/dialogs';
import { DeadlinesView } from '../components/yearEnd/Deadlines';
import { DocumentsView, RequestWizard } from '../components/yearEnd/Documents';
import { InsightsView } from '../components/yearEnd/Insights';
import { Matrix } from '../components/yearEnd/Matrix';
import { NotesView } from '../components/yearEnd/NotesView';
import { Overview, Pulse } from '../components/yearEnd/Overview';
import { PlanView, usePlanner } from '../components/yearEnd/PlanView';
import { StartSeason } from '../components/yearEnd/StartSeason';
import { useSeason, useSeasonYears } from '../components/yearEnd/useSeason';
import { IS_ARTIFACT } from '../data/config';
import { useStore } from '../data/store';
import { MILESTONE, seasonFor, type MilestoneKey } from '../lib/yearEnd';
import { downloadText } from '../lib/download';
import { seasonCsv } from '../lib/yearEndTexts';
import { useRoute } from '../router';
import { Button, IconButton } from '../ui/button';
import { cn } from '../ui/cn';
import { Menu, MenuItem, MenuSeparator } from '../ui/overlay';

type Tab = 'overview' | 'clients' | 'deadlines' | 'board' | 'plan' | 'checklist' | 'documents' | 'notes' | 'charts' | 'insights';
const TAB_IDS: Tab[] = ['overview', 'clients', 'deadlines', 'board', 'plan', 'checklist', 'documents', 'notes', 'charts', 'insights'];

export function YearEnd() {
  const { repo, today, clientById } = useStore();
  const { query, navigate } = useRoute();
  const years = useSeasonYears();
  const asked = Number(query.get('year'));
  const year = years.includes(asked) ? asked : seasonFor(today);
  const season = useSeason(year);
  const plan = usePlanner(season);
  const tab: Tab = TAB_IDS.find((t) => t === query.get('tab')) ?? 'overview';
  const [highlight, setHighlight] = useState<MilestoneKey | null>(null);
  const [openId, setOpenId] = useState<string | null>(() => query.get('client'));
  const [request, setRequest] = useState<string[] | null>(null);
  const [dialog, setDialog] = useState<'tasks' | 'settings' | 'add' | 'brreg' | null>(null);
  const matrixRef = useRef<HTMLDivElement>(null);
  const row = season.rows.find((r) => r.client.id === openId) ?? null;
  const clientName = (id: string) => clientById.get(id)?.name ?? 'A client';

  // The tab, season and open client live in the address, so a link (from Home, the palette or a client) lands right.
  const go = (change: Record<string, string | null>, replace = true) => {
    const q = new URLSearchParams(query);
    for (const [k, v] of Object.entries(change)) if (v === null) q.delete(k); else q.set(k, v);
    const qs = q.toString();
    navigate(`/year-end${qs ? `?${qs}` : ''}`, { replace });
  };
  const setTab = (t: Tab) => go({ tab: t === 'overview' ? null : t, client: null });
  // A link to a client (from Home or a client's page) opens its panel once the season has loaded.
  useEffect(() => { const c = query.get('client'); if (c) setOpenId(c); }, [query]);

  // A step picked from the overview or the deadlines: the client list, sorted by who still has it left.
  const pick = (key: MilestoneKey) => {
    setHighlight((h) => (h === key && tab === 'clients' ? null : key));
    if (tab !== 'clients') setTab('clients');
    requestAnimationFrame(() => matrixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const open = (id: string) => setOpenId(id);
  const notAsked = season.rows.filter((r) => r.docs.requested === 0).map((r) => r.client.id);
  const exportCsv = () => {
    const csv = seasonCsv(season.rows.map((r) => ({ name: r.client.name, data: r.data, views: r.views, risk: r.risk.level, docs: { received: r.docs.received, total: r.docs.total } })));
    downloadText(`Årsoppgjør ${year}.csv`, csv, 'text/csv;charset=utf-8');
  };
  const counts = useMemo(() => ({
    late: season.rows.filter((r) => r.risk.level === 'late').length,
    unplanned: season.rows.filter((r) => !r.data.plannedWeek && r.views.some((v) => v.key === 'closing' && (v.state === 'todo' || v.state === 'doing'))).length,
    docs: season.rows.filter((r) => r.docs.received < r.docs.total || !r.docs.total).length,
    overdue: season.summary.reduce((n, s) => n + s.overdue, 0),
    notes: season.rows.filter((r) => r.data.notes.trim() || r.data.nextYear.trim() || r.prev?.data.nextYear.trim()).length,
  }), [season.rows, season.summary]);

  const TABS: { id: Tab; label: string; icon: typeof LayoutGrid; badge?: number; alert?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'clients', label: 'Clients', icon: Users, badge: counts.late || undefined, alert: true },
    { id: 'deadlines', label: 'Deadlines', icon: AlarmClock, badge: counts.overdue || undefined, alert: true },
    { id: 'board', label: 'Board', icon: Columns3 },
    { id: 'plan', label: 'Timeline', icon: CalendarRange, badge: counts.unplanned || undefined },
    { id: 'checklist', label: 'Checklist', icon: ListChecks },
    { id: 'documents', label: 'Documents', icon: FileText },
    { id: 'notes', label: 'Notes', icon: NotebookPen, badge: counts.notes || undefined },
    { id: 'charts', label: 'Risk & capacity', icon: ChartScatter },
    { id: 'insights', label: 'Insights', icon: TrendingUp },
  ];

  return (
    <Page title={`Årsoppgjør ${year}`} docTitle="Årsoppgjør" wide
      titleExtra={years.length > 1 && (
        <select value={year} aria-label="Season" onChange={(e) => go({ year: e.target.value, client: null }, false)}
          className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[13px] font-medium print:hidden">
          {years.map((y) => <option key={y} value={y}>Regnskapsår {y}</option>)}
        </select>
      )}
      actions={season.started && (
        <div className="flex items-center gap-2 print:hidden">
          {counts.unplanned > 0 && <Button variant="primary" onClick={() => void plan('rest')}><Wand2 /> Plan the season</Button>}
          <Menu align="end" label="More season actions" trigger={<IconButton label="More season actions"><MoreHorizontal /></IconButton>}>
            <MenuItem onSelect={() => setRequest(notAsked)} disabled={!notAsked.length}><Mail /> Ask for documents…</MenuItem>
            <MenuItem onSelect={() => setDialog('tasks')}><ListPlus /> Create tasks for the steps…</MenuItem>
            <MenuItem onSelect={() => setDialog('add')}><UserPlus /> Add clients…</MenuItem>
            {repo.registry && <MenuItem onSelect={() => setDialog('brreg')}><Building2 /> Check Brønnøysund…</MenuItem>}
            <MenuSeparator />
            {!IS_ARTIFACT && <MenuItem onSelect={exportCsv}><Download /> Export to Excel (CSV)</MenuItem>}
            <MenuItem onSelect={() => window.print()}><Printer /> Print</MenuItem>
            <MenuItem onSelect={() => navigate(`/year-end/wall${year !== seasonFor(today) ? `?year=${year}` : ''}`)}><MonitorPlay /> Wall screen</MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => setDialog('settings')}><Settings2 /> Season settings…</MenuItem>
          </Menu>
        </div>
      )}>
      {!repo.yearEnd && (
        <div className="mb-5 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-[13px] text-ink">
          <span className="font-semibold">Årsoppgjør needs a database update.</span> Run <span className="num">ledger.sql</span> again in Supabase (Settings explains how), then reload. Until then nothing here can be saved.
        </div>
      )}
      {!season.started ? <StartSeason season={season} /> : (
        <div className="flex flex-col gap-4">
          <div role="tablist" aria-label="Season views" className="-mx-4 flex gap-0.5 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0 print:hidden">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={cn('group -mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[13px] font-medium transition-colors', tab === t.id ? 'border-accent text-ink' : 'border-transparent text-ink-3 hover:text-ink')}>
                <t.icon className={cn('size-4 transition-colors', tab === t.id ? 'text-accent' : 'text-ink-3 group-hover:text-ink-2')} /> {t.label}
                {t.badge !== undefined && <span className={cn('num rounded-full px-1.5 text-[11px]', t.alert ? 'bg-danger-soft text-danger' : 'bg-sunken text-ink-3')}>{t.badge}</span>}
              </button>
            ))}
          </div>
          {tab !== 'overview' && <Pulse season={season} />}
          {tab === 'overview' && <Overview season={season} clientName={clientName} onPick={pick} onOpen={open} onRequest={setRequest} onPlan={() => void plan('rest')} />}
          {tab === 'clients' && (
            <div ref={matrixRef} className="min-w-0 scroll-mt-20 animate-rise-in">
              {highlight && (
                <div className="mb-2 flex items-center gap-2 text-[12.5px] text-ink-2">
                  <ClipboardList className="size-4 text-accent" /> Sorted by who still has <span className="font-medium text-ink" lang="nb">{MILESTONE[highlight].short}</span> left.
                  <button className="font-medium text-accent hover:underline" onClick={() => setHighlight(null)}>Clear</button>
                </div>
              )}
              <Matrix season={season} highlight={highlight} onOpen={(c) => setOpenId(c.id)} />
            </div>
          )}
          {tab === 'deadlines' && <DeadlinesView season={season} clientName={clientName} onOpen={open} onPick={pick} />}
          {tab === 'board' && <div className="animate-rise-in"><Board season={season} onOpen={(r) => setOpenId(r.client.id)} /></div>}
          {tab === 'plan' && <div className="animate-rise-in"><PlanView season={season} onOpen={(r) => setOpenId(r.client.id)} /></div>}
          {tab === 'checklist' && <ChecklistView season={season} clientName={clientName} onOpen={open} />}
          {tab === 'documents' && <div className="animate-rise-in"><DocumentsView season={season} onRequest={setRequest} onOpen={(r) => setOpenId(r.client.id)} /></div>}
          {tab === 'notes' && <NotesView season={season} onOpen={open} />}
          {tab === 'charts' && (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 animate-rise-in 2xl:grid-cols-2">
              <RiskChart season={season} onOpen={(r) => setOpenId(r.client.id)} />
              <CapacityChart season={season} onPlan={() => void plan('rest')} />
            </div>
          )}
          {tab === 'insights' && <div className="animate-rise-in"><InsightsView season={season} /></div>}
          {season.excluded.length > 0 && (
            <p className="text-[12px] text-ink-3">
              Left out of this season: {season.excluded.map((x) => x.client.name).join(', ')}.{' '}
              <button className="font-medium text-accent hover:underline" onClick={() => setDialog('add')}>Add back</button>
            </p>
          )}
          <p className="max-w-3xl text-[11.5px] leading-relaxed text-ink-3">
            Ledger tracks your own work on the year-end. It doesn’t file anything, and a step marked done isn’t a receipt: Altinn, Skatteetaten and
            Brønnøysundregistrene show what they have received. Deadlines are the usual ones, moved past weekends and public holidays where the
            authorities move them; check theirs for changes and for clients with their own deadlines.
          </p>
        </div>
      )}
      <ClientSeasonSheet season={season} row={row} onOpenChange={(o) => { if (!o) { setOpenId(null); if (query.get('client')) go({ client: null }); } }} />
      <RequestWizard season={season} clientIds={request ?? []} open={!!request} onOpenChange={(o) => !o && setRequest(null)} />
      <CreateTasksDialog season={season} open={dialog === 'tasks'} onOpenChange={(o) => setDialog(o ? 'tasks' : null)} />
      <SeasonSettingsDialog season={season} open={dialog === 'settings'} onOpenChange={(o) => setDialog(o ? 'settings' : null)} />
      <AddClientsDialog season={season} open={dialog === 'add'} onOpenChange={(o) => setDialog(o ? 'add' : null)} />
      <BrregCheckDialog season={season} open={dialog === 'brreg'} onOpenChange={(o) => setDialog(o ? 'brreg' : null)} />
    </Page>
  );
}
