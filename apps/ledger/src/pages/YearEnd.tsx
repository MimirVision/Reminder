// Årsoppgjør: the whole Norwegian year-end season on one page. Set it up once (who is in, and what each client is),
// then follow it in tabs: an overview of how far it has come and what needs you now, every client against every step,
// the deadlines in date order, a board, a plan of the weeks, the checklist across clients, the documents to collect,
// the notes, risk and capacity, and how the season compares with last year.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, ChevronsUpDown, Database, Download, ListPlus, Mail, MonitorPlay, MoreHorizontal, Printer, Settings2, UserPlus, Wand2 } from 'lucide-react';
import { Page } from '../components/Shell';
import { Board } from '../components/yearEnd/Board';
import { BrregCheckDialog } from '../components/yearEnd/BrregCheck';
import { CapacityChart, RiskChart } from '../components/yearEnd/Charts';
import { ChecklistView } from '../components/yearEnd/ChecklistView';
import { ClientSeasonSheet } from '../components/yearEnd/ClientSeason';
import { AddClientsDialog, CreateTasksDialog, SeasonSettingsDialog } from '../components/yearEnd/dialogs';
import { DeadlinesView } from '../components/yearEnd/Deadlines';
import { DocumentsView, RequestWizard } from '../components/yearEnd/Documents';
import { SeasonLine } from '../components/yearEnd/Hero';
import { InsightsView } from '../components/yearEnd/Insights';
import { Matrix } from '../components/yearEnd/Matrix';
import { NotesView } from '../components/yearEnd/NotesView';
import { Overview } from '../components/yearEnd/Overview';
import { PlanView, usePlanner } from '../components/yearEnd/PlanView';
import { StartSeason } from '../components/yearEnd/StartSeason';
import { useSeason, useSeasonYears } from '../components/yearEnd/useSeason';
import { IS_ARTIFACT } from '../data/config';
import { useStore } from '../data/store';
import { seasonFor, type MilestoneKey } from '../lib/yearEnd';
import { PHONE, useMedia } from '../lib/media';
import { downloadText } from '../lib/download';
import { seasonCsv } from '../lib/yearEndTexts';
import { useRoute } from '../router';
import { Button, IconButton } from '../ui/button';
import { Notice } from '../ui/notice';
import { Menu, MenuItem, MenuLabel, MenuRadio, MenuSeparator } from '../ui/overlay';
import { Tabs, type TabItem } from '../ui/tabs';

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

  // A step picked from the overview, the deadlines or a column heading: the client list, sorted by who still has it left.
  const pick = (key: MilestoneKey) => {
    setHighlight((h) => (h === key && tab === 'clients' ? null : key));
    if (tab === 'clients') return;
    setTab('clients');
    requestAnimationFrame(() => matrixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const open = (id: string) => setOpenId(id);
  const notAsked = season.rows.filter((r) => r.docs.client.requested === 0).map((r) => r.client.id);
  const exportCsv = () => {
    const csv = seasonCsv(season.rows.map((r) => ({ name: r.client.name, data: r.data, views: r.views, risk: r.risk.level, docs: { received: r.docs.done, total: r.docs.total } })));
    downloadText(`Årsoppgjør ${year}.csv`, csv, 'text/csv;charset=utf-8');
  };
  const counts = useMemo(() => ({
    late: season.rows.filter((r) => r.risk.level === 'late').length,
    unplanned: season.rows.filter((r) => !r.data.plannedWeek && r.views.some((v) => v.key === 'closing' && (v.state === 'todo' || v.state === 'doing'))).length,
    overdue: season.summary.reduce((n, s) => n + s.overdue, 0),
    notes: season.rows.filter((r) => r.data.notes.trim() || r.data.nextYear.trim() || r.prev?.data.nextYear.trim()).length,
  }), [season.rows, season.summary]);

  const phone = useMedia(PHONE), canPlan = counts.unplanned > 0 && tab !== 'plan';

  // In groups: the season, then the clients four ways, what is collected and ticked, and how it is going.
  const tabs: TabItem<Tab>[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'clients', label: 'Clients', count: counts.late || undefined, alert: true, divide: true },
    { id: 'deadlines', label: 'Deadlines', count: counts.overdue || undefined, alert: true },
    { id: 'board', label: 'Board' },
    { id: 'plan', label: 'Timeline' },
    { id: 'checklist', label: 'Checklist', divide: true },
    { id: 'documents', label: 'Documents' },
    { id: 'notes', label: 'Notes', count: counts.notes || undefined },
    { id: 'charts', label: 'Risk & capacity', divide: true },
    { id: 'insights', label: 'Insights' },
  ];

  return (
    <Page title={`Årsoppgjør ${year}`} docTitle="Årsoppgjør" wide
      titleExtra={years.length > 1 && (
        <span className="-ml-3 print:hidden">
          <Menu label="Change season" trigger={<IconButton label="Change season"><ChevronsUpDown /></IconButton>}>
            <MenuLabel>Season</MenuLabel>
            <MenuRadio value={String(year)} onChange={(y) => go({ year: y, client: null }, false)} options={years.map((y) => ({ value: String(y), label: <span className="num">{y}</span> }))} />
          </Menu>
        </span>
      )}
      subtitle={season.started ? <SeasonLine season={season} overview={tab === 'overview'} /> : undefined}
      actions={season.started && (
        <div className="flex items-center gap-1.5 print:hidden">
          {/* The timeline has its own, next to what it plans. On a phone it is in the menu: the title keeps its row. */}
          {canPlan && !phone && <Button onClick={() => void plan('rest')}><Wand2 /> Plan the season</Button>}
          <Menu align="end" label="More season actions" trigger={<IconButton label="More season actions"><MoreHorizontal /></IconButton>}>
            {canPlan && phone && <MenuItem onSelect={() => void plan('rest')}><Wand2 /> Plan the season</MenuItem>}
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
        <Notice icon={Database} tone="warn" className="mb-4" title="Årsoppgjør needs a database update.">
          Run <span className="code">ledger.sql</span> again in Supabase (Settings explains how), then reload. Until then nothing here can be saved.
        </Notice>
      )}
      {!season.started ? <StartSeason season={season} /> : (
        <div className="flex flex-col gap-4">
          <Tabs label="Season views" items={tabs} value={tab} onChange={setTab} className="-mx-4 px-4 md:-mx-8 md:px-8 print:hidden" />
          {tab === 'overview' && <Overview season={season} clientName={clientName} onPick={pick} onOpen={open} onRequest={setRequest} onPlan={() => void plan('rest')} onRisk={() => setTab('clients')} />}
          {tab === 'clients' && (
            <div ref={matrixRef} className="min-w-0 scroll-mt-20 animate-rise-in">
              <Matrix season={season} highlight={highlight} onPick={pick} onClear={() => setHighlight(null)} onOpen={(c) => setOpenId(c.id)} />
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
            <p className="text-small text-ink-3">
              Left out of this season: {season.excluded.map((x) => x.client.name).join(', ')}.{' '}
              <button className="font-medium text-accent hover:underline" onClick={() => setDialog('add')}>Add back</button>
            </p>
          )}
          <p className="max-w-[92ch] text-caption leading-relaxed text-pretty text-ink-3">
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
