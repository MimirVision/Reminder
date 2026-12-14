// Årsoppgjør: the whole Norwegian year-end season on one page. Set it up once (who is in, and what each client is),
// then follow it: how far it has come, the deadlines counting down, what needs you now, every client against every
// step, a plan of the weeks, and the documents to collect.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CalendarRange, ChartScatter, ClipboardList, Columns3, MonitorPlay, Download, FileText, LayoutGrid, ListPlus, Mail, MoreHorizontal, Printer, Settings2, UserPlus, Wand2 } from 'lucide-react';
import { Page } from '../components/Shell';
import { Board } from '../components/yearEnd/Board';
import { BrregCheckDialog } from '../components/yearEnd/BrregCheck';
import { CapacityChart, RiskChart } from '../components/yearEnd/Charts';
import { ClientSeasonSheet } from '../components/yearEnd/ClientSeason';
import { AddClientsDialog, CreateTasksDialog, SeasonSettingsDialog } from '../components/yearEnd/dialogs';
import { DocumentsView, RequestWizard } from '../components/yearEnd/Documents';
import { Hero, Road } from '../components/yearEnd/Hero';
import { FocusList, Matrix } from '../components/yearEnd/Matrix';
import { PlanView, usePlanner } from '../components/yearEnd/PlanView';
import { StartSeason } from '../components/yearEnd/StartSeason';
import { StrayNotice } from '../components/yearEnd/Stray';
import { useSeason, useSeasonYears } from '../components/yearEnd/useSeason';
import { IS_ARTIFACT } from '../data/config';
import { useStore } from '../data/store';
import type { MilestoneKey } from '../lib/yearEnd';
import { seasonFor } from '../lib/yearEnd';
import { downloadText } from '../lib/download';
import { seasonCsv } from '../lib/yearEndTexts';
import { useRoute } from '../router';
import { Button, IconButton } from '../ui/button';
import { cn } from '../ui/cn';
import { Menu, MenuItem, MenuSeparator } from '../ui/overlay';

type Tab = 'overview' | 'board' | 'plan' | 'charts' | 'documents';
const TAB_IDS: Tab[] = ['overview', 'board', 'plan', 'charts', 'documents'];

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

  const pick = (key: MilestoneKey) => {
    setHighlight((h) => (h === key ? null : key));
    if (tab !== 'overview') setTab('overview');
    requestAnimationFrame(() => matrixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const notAsked = season.rows.filter((r) => r.docs.requested === 0).map((r) => r.client.id);
  const exportCsv = () => {
    const csv = seasonCsv(season.rows.map((r) => ({ name: r.client.name, data: r.data, views: r.views, risk: r.risk.level, docs: { received: r.docs.received, total: r.docs.total } })));
    downloadText(`Årsoppgjør ${year}.csv`, csv, 'text/csv;charset=utf-8');
  };
  const counts = useMemo(() => ({
    late: season.rows.filter((r) => r.risk.level === 'late').length,
    unplanned: season.rows.filter((r) => !r.data.plannedWeek && r.views.some((v) => v.key === 'closing' && (v.state === 'todo' || v.state === 'doing'))).length,
    docs: season.rows.filter((r) => r.docs.received < r.docs.total || !r.docs.total).length,
  }), [season.rows]);

  const TABS: { id: Tab; label: string; icon: typeof LayoutGrid; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid, badge: counts.late || undefined },
    { id: 'board', label: 'Board', icon: Columns3 },
    { id: 'plan', label: 'Timeline', icon: CalendarRange, badge: counts.unplanned || undefined },
    { id: 'charts', label: 'Risk & capacity', icon: ChartScatter },
    { id: 'documents', label: 'Documents', icon: FileText },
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
          <Hero season={season} onPick={pick} />
          <Road season={season} onPick={pick} clientName={clientName} />
          <StrayNotice season={season} />
          <div role="tablist" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0 print:hidden">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={cn('-mb-px flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-[13px] font-medium transition-colors', tab === t.id ? 'border-accent text-ink' : 'border-transparent text-ink-3 hover:text-ink')}>
                <t.icon className="size-4" /> {t.label}
                {t.badge !== undefined && <span className={cn('num rounded-full px-1.5 text-[11px]', t.id === 'overview' ? 'bg-danger-soft text-danger' : 'bg-sunken text-ink-3')}>{t.badge}</span>}
              </button>
            ))}
          </div>
          {tab === 'overview' && (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1900px]:grid-cols-[minmax(0,1fr)_380px]">
              <div className="min-[1900px]:order-2"><FocusList season={season} clientName={clientName} onOpen={setOpenId} onRequest={setRequest} onPlan={() => void plan('rest')} /></div>
              <div ref={matrixRef} className="min-w-0 scroll-mt-20 min-[1900px]:order-1">
                {highlight && (
                  <div className="mb-2 flex items-center gap-2 text-[12.5px] text-ink-2">
                    <ClipboardList className="size-4 text-accent" /> Sorted by who still has this step left.
                    <button className="font-medium text-accent hover:underline" onClick={() => setHighlight(null)}>Clear</button>
                  </div>
                )}
                <Matrix season={season} highlight={highlight} onOpen={(c) => setOpenId(c.id)} />
              </div>
            </div>
          )}
          {tab === 'board' && <Board season={season} onOpen={(r) => setOpenId(r.client.id)} />}
          {tab === 'plan' && <PlanView season={season} onOpen={(r) => setOpenId(r.client.id)} />}
          {tab === 'charts' && (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 2xl:grid-cols-2">
              <RiskChart season={season} onOpen={(r) => setOpenId(r.client.id)} />
              <CapacityChart season={season} onPlan={() => void plan('rest')} />
            </div>
          )}
          {tab === 'documents' && <DocumentsView season={season} onRequest={setRequest} onOpen={(r) => setOpenId(r.client.id)} />}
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
