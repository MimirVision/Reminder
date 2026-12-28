// Settings: a card per topic with one row per setting, saved the moment it is changed. The topics are listed down the side.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { canPromptInstall, isInstalled, onInstallChange, promptInstall } from '../lib/install';
import { AlertTriangle, ArrowDownUp, Bell, CalendarDays, Check, Database, Download, FileSpreadsheet, ListChecks, LogOut, Palette, RefreshCw, RotateCcw, Trash2, Upload, UserRound } from 'lucide-react';
import { cn } from '../ui/cn';
import { Page } from '../components/Shell';
import { useStore } from '../data/store';
import { downloadText } from '../lib/download';
import { parseBackup, toBackup } from '../data/repo';
import { buildSeed } from '../data/seed';
import { DemoRepo } from '../data/demoRepo';
import { DEFAULT_THEME, IS_ARTIFACT, supabase, setDemoChoice, supabaseConfigured } from '../data/config';
import { useToast } from '../ui/toast';
import { formatCount, formatTimestamp, setLocale } from '../lib/format';
import { typeColor } from '../lib/insights';
import { STATUS_LABEL, TYPE_LABEL, PRIORITY_LABEL } from '../lib/labels';
import { TASK_TYPES, type Accent, type TaskType, type WorkspaceSettings } from '../lib/types';
import { calendarOf } from '../lib/holidays';
import { ChecklistEditor, fromLines } from '../components/Checklist';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input, Segmented, Select, SettingRow } from '../ui/field';
import { arrowKeys } from '../ui/marker';
import { Notice } from '../ui/notice';
import { Confirm } from '../ui/overlay';
import { Tip } from '../ui/tooltip';
import { Link, useRoute } from '../router';
import { NotificationSettings } from '../components/Notifications';
import { useUI } from '../components/ui-state';

const SECTIONS = [
  { id: 'general', label: 'General', icon: UserRound },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'dates', label: 'Dates and calendar', icon: CalendarDays },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'checklists', label: 'Checklists', icon: ListChecks },
  { id: 'files', label: 'Import and backup', icon: ArrowDownUp },
  { id: 'data', label: 'App and data', icon: Database },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

function Section({ id, title, description, children }: { id: SectionId; title?: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card as="section" id={id} aria-labelledby={`${id}-title`} className="scroll-mt-[72px]">
      <header className="border-b border-line px-[18px] py-3">
        <h2 id={`${id}-title`} className="text-title font-semibold">{title ?? SECTIONS.find((x) => x.id === id)!.label}</h2>
        {description && <p className="mt-0.5 text-small text-pretty text-ink-3">{description}</p>}
      </header>
      <div className="divide-y divide-line/70">{children}</div>
    </Card>
  );
}

const jump = (id: string, smooth: boolean) => document.getElementById(id)?.scrollIntoView({
  block: 'start', behavior: smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto',
});

/** The sections down the left side, with the one being read marked. /settings?section=notifications opens at that one. */
function SectionNav() {
  const { query } = useRoute();
  const asked = query.get('section');
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  // While a click scrolls the page, the clicked one stays marked instead of every one on the way.
  const held = useRef(0);
  useEffect(() => {
    const on = () => {
      if (Date.now() < held.current) return;
      const at = SECTIONS.findLast((x) => (document.getElementById(x.id)?.getBoundingClientRect().top ?? Infinity) <= 150);
      setActive(at?.id ?? SECTIONS[0].id);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    if (!asked) return;
    held.current = Date.now() + 700;
    setActive(asked);
    jump(asked, false);
  }, [asked]);
  return (
    <nav aria-label="Settings sections" className="sticky top-[72px] flex flex-col gap-0.5 self-start max-lg:hidden">
      {SECTIONS.map(({ id, label, icon: Icon }) => (
        <Link key={id} to={`/settings?section=${id}`} aria-current={active === id ? 'true' : undefined}
          onClick={() => { held.current = Date.now() + 700; setActive(id); jump(id, true); }}
          className={cn('flex h-8 items-center gap-2.5 rounded-md px-2.5 text-body transition-colors', active === id ? 'bg-ink/[0.06] font-medium text-ink' : 'text-ink-2 hover:bg-ink/[0.035] hover:text-ink')}>
          <Icon className={cn('size-4', active === id ? 'text-accent' : 'text-ink-3')} />{label}
        </Link>
      ))}
    </nav>
  );
}

/** A tiny Ledger in each theme: easier to choose from than three words. */
function ThemePicker({ value, onChange }: { value: 'light' | 'dark' | 'system'; onChange: (v: 'light' | 'dark' | 'system') => void }) {
  const mini = (dark: boolean, half?: boolean) => {
    const c = dark ? { page: '#141518', side: '#0f1013', card: '#1c1d21', line: '#2c2e34', text: '#4a4d55' } : { page: '#f5f4f0', side: '#17181c', card: '#ffffff', line: '#e2e0d9', text: '#cfcdc5' };
    return (
      <span className="absolute inset-0 flex" style={{ background: c.page, clipPath: half ? 'inset(0 0 0 50%)' : undefined }}>
        <span className="flex w-[22%] flex-col gap-[3px] p-[5px]" style={{ background: c.side }}>{[70, 100, 80].map((w) => <span key={w} className="h-[3px] rounded-full bg-white/25" style={{ width: `${w}%` }} />)}</span>
        <span className="flex flex-1 flex-col gap-1 p-[6px]">
          <span className="h-[4px] w-2/5 rounded-full" style={{ background: c.text }} />
          <span className="flex flex-1 flex-col justify-center gap-[4px] rounded-[3px] border px-[5px]" style={{ background: c.card, borderColor: c.line }}>
            {[82, 60, 72].map((w) => <span key={w} className="h-[3px] rounded-full" style={{ width: `${w}%`, background: c.text }} />)}
          </span>
        </span>
      </span>
    );
  };
  return (
    <div role="radiogroup" aria-label="Theme" onKeyDown={arrowKeys('[role=radio]')} className="flex gap-3">
      {([['light', 'Light'], ['dark', 'Dark'], ['system', 'System']] as const).map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} tabIndex={value === v ? 0 : -1} onClick={() => onChange(v)} className="group flex flex-col items-center gap-1.5 rounded-lg">
          <span aria-hidden className={cn('relative block h-[58px] w-[88px] overflow-hidden rounded-lg ring-offset-2 ring-offset-surface transition-shadow', value === v ? 'ring-2 ring-accent' : 'ring-1 ring-line-strong group-hover:ring-control')}>
            {v === 'system' ? <>{mini(false)}{mini(true, true)}</> : mini(v === 'dark')}
          </span>
          <span className={cn('text-small', value === v ? 'font-medium text-ink' : 'text-ink-3 group-hover:text-ink')}>{label}</span>
        </button>
      ))}
    </div>
  );
}

const ACCENTS: { id: Accent; label: string; swatch: string }[] = [
  { id: 'cobalt', label: 'Cobalt', swatch: '#2b59e3' }, { id: 'violet', label: 'Violet', swatch: '#6a45d9' }, { id: 'teal', label: 'Teal', swatch: '#0e7c72' },
  { id: 'amber', label: 'Amber', swatch: '#b4560f' }, { id: 'rose', label: 'Rose', swatch: '#c03462' }, { id: 'graphite', label: 'Graphite', swatch: '#2e3038' },
];

const ZONES = (() => {
  try { return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone'); } catch { return ['Europe/Oslo', 'Europe/Stockholm', 'Europe/Copenhagen', 'Europe/London', 'UTC']; }
})();


const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function Settings({ email }: { email?: string | null }) {
  const { snap, repo, run, lastGeneration, today, clientById, reload, saveSettings: store } = useStore();
  const toast = useToast();
  const ui = useUI();
  // The hosted page can't start downloads, so there the export goes to the clipboard instead.
  const save = (name: string, text: string, type: string) => {
    if (!IS_ARTIFACT) return downloadText(name, text, type);
    navigator.clipboard.writeText(text).then(
      () => toast.show(`Copied to the clipboard. Paste it into a file named ${name} to keep it.`),
      () => toast.show('Your browser didn’t allow copying. Run Ledger from the repository to download files.', { tone: 'error' }),
    );
  };
  const s = snap.workspace.settings;
  const [name, setName] = useState(s.displayName ?? '');
  const [wsName, setWsName] = useState(snap.workspace.name);
  const [confirm, setConfirm] = useState<null | 'erase' | 'seed' | 'reset-demo'>(null);
  const [eraseText, setEraseText] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const saveSettings = (patch: Partial<WorkspaceSettings>, msg = 'Saved') =>
    store(patch).then((ok) => { if (ok) toast.show(msg); });
  const stamp = today;
  const empty = snap.clients.length === 0 && snap.occurrences.length === 0;

  const exportJson = () => save(`ledger-backup-${stamp}.json`, JSON.stringify(toBackup(snap), null, 2), 'application/json');
  const exportCsv = () => {
    const head = ['Client', 'Reference', 'Task', 'Period', 'Due date', 'Status', 'Priority', 'Type', 'Tags', 'Completed at', 'Notes'];
    const rows = [...snap.occurrences].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((o) => {
      const c = clientById.get(o.clientId);
      return [c?.name, c?.reference, o.title, o.periodKey ?? '', o.dueDate, STATUS_LABEL[o.status], PRIORITY_LABEL[o.priority], TYPE_LABEL[o.taskType], o.tags.join(' '), o.completedAt ?? '', o.description];
    });
    save(`ledger-tasks-${stamp}.csv`, '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
  };
  const restore = async (f: File) => {
    let backup;
    try { backup = parseBackup(JSON.parse(await f.text())); } catch (e) {
      await run(async () => { throw e instanceof SyntaxError ? new Error('That file is not valid JSON.') : e; });
      return;
    }
    await run((r) => r.restore(backup), { generate: true, success: `Restored ${backup.clients.length} clients and ${backup.occurrences.length} tasks` });
  };

  return (
    <Page title="Settings" narrow>
      <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-[196px_minmax(0,760px)]">
        <SectionNav />
        <div className="flex min-w-0 flex-col gap-5 max-lg:max-w-[760px]">
          {repo.mode === 'supabase' && !repo.yearEnd && <DatabaseUpdate />}

          <Section id="general">
            <SettingRow label="Your name" hint="For the greeting on Home.">
              {(p) => <Input {...p} className="sm:w-60" value={name} maxLength={60} placeholder="First name" onChange={(e) => setName(e.target.value)} onBlur={() => name !== (s.displayName ?? '') && void saveSettings({ displayName: name.trim() })} />}
            </SettingRow>
            <SettingRow label="Workspace name" hint="Under the logo in the sidebar.">
              {(p) => <Input {...p} className="sm:w-60" value={wsName} maxLength={100} onChange={(e) => setWsName(e.target.value)}
                onBlur={() => wsName.trim() && wsName !== snap.workspace.name && void run((r) => r.updateWorkspace({ name: wsName.trim() }), { success: 'Saved' })} />}
            </SettingRow>
            <SettingRow label="Open Ledger on">
              <Segmented label="Start page" value={s.startPage ?? 'home'} onChange={(v) => void saveSettings({ startPage: v })} options={[{ value: 'home', label: 'Home' }, { value: 'tasks', label: 'My Tasks' }, { value: 'calendar', label: 'Calendar' }]} />
            </SettingRow>
            <SettingRow label="Home layout" hint="Customize on Home adds, moves and resizes its widgets.">
              <Button onClick={() => void saveSettings({ homeLayout: undefined, homeLayoutWide: undefined }, 'Home reset to the default layout')}><RotateCcw /> Reset layout</Button>
            </SettingRow>
          </Section>

          <Section id="appearance" description="Saved to your workspace, so it follows you to other devices.">
            <SettingRow label="Theme" hint="System follows your device.">
              <ThemePicker value={s.theme ?? DEFAULT_THEME} onChange={(v) => void saveSettings({ theme: v })} />
            </SettingRow>
            <SettingRow label="Accent colour" hint="Buttons, links and what is chosen.">
              <div role="radiogroup" aria-label="Accent colour" onKeyDown={arrowKeys('[role=radio]')} className="flex flex-wrap gap-2.5">
                {ACCENTS.map((a) => {
                  const on = (s.accent ?? 'cobalt') === a.id;
                  return (
                    <Tip key={a.id} label={a.label}>
                      <button type="button" role="radio" aria-checked={on} aria-label={a.label} tabIndex={on ? 0 : -1} onClick={() => !on && void saveSettings({ accent: a.id }, `Accent: ${a.label}`)}
                        className={cn('flex size-7 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-surface transition-shadow', on ? 'ring-2 ring-ink' : 'ring-1 ring-ink/10 hover:ring-2 hover:ring-control')} style={{ background: a.swatch }}>
                        {on && <Check className="size-3.5" strokeWidth={3} />}
                      </button>
                    </Tip>
                  );
                })}
              </div>
            </SettingRow>
            <SettingRow label="Density" hint="Compact fits more rows on the screen.">
              <Segmented label="Density" value={s.density ?? 'comfortable'} onChange={(v) => void saveSettings({ density: v })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} />
            </SettingRow>
          </Section>

          <Section id="dates">
            <SettingRow label="Time zone" hint="Decides when “today” starts, here and for the nightly run.">
              {(p) => (
                <Select {...p} className="sm:w-60" value={snap.workspace.timezone} onChange={(e) => void run((r) => r.updateWorkspace({ timezone: e.target.value }), { generate: true, success: 'Time zone saved' })}>
                  {(ZONES.includes(snap.workspace.timezone) ? ZONES : [snap.workspace.timezone, ...ZONES]).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
                </Select>
              )}
            </SettingRow>
            <SettingRow label="Date format">
              {(p) => (
                <Select {...p} className="sm:w-60" value={s.locale ?? 'en-GB'} onChange={(e) => { setLocale(e.target.value); void saveSettings({ locale: e.target.value }); }}>
                  <option value="en-GB">16 Oct 2026 (English, UK)</option>
                  <option value="nb-NO">16. okt. 2026 (Norsk)</option>
                  <option value="en-US">Oct 16, 2026 (English, US)</option>
                  <option value="sv-SE">16 okt. 2026 (Svenska)</option>
                  <option value="da-DK">16. okt. 2026 (Dansk)</option>
                </Select>
              )}
            </SettingRow>
            <SettingRow label="Public holidays" hint={repo.current
              ? 'Schedules that move off weekends move off these days too. Tasks already created keep their dates.'
              : 'Available after the database update at the top of this page.'}>
              <Segmented label="Public holidays" value={calendarOf(s)} onChange={(v) => void saveSettings({ holidays: v }, v === 'NO' ? 'Norwegian holidays are now non-working days' : 'Only weekends move due dates now')}
                options={[{ value: 'NO', label: 'Norway' }, { value: 'none', label: 'Weekends only' }]} />
            </SettingRow>
            <SettingRow label="Calendar opens in">
              {(p) => (
                <Select {...p} className="sm:w-60" value={s.defaultCalendarView ?? 'month'} onChange={(e) => void saveSettings({ defaultCalendarView: e.target.value as NonNullable<WorkspaceSettings['defaultCalendarView']> })}>
                  <option value="year">Year</option><option value="month">Month</option><option value="week">Week</option>
                  <option value="day">Day</option><option value="agenda">Agenda (a list)</option><option value="clients">Clients (rows per client)</option>
                </Select>
              )}
            </SettingRow>
            <SettingRow label="New schedules create tasks" hint="How long before the due date. Each schedule can choose its own.">
              {(p) => (
                <div className="flex items-center gap-2.5">
                  <Input {...p} type="number" className="num !w-[68px] text-right" min={0} max={366} defaultValue={s.defaultLeadDays ?? 21}
                    onBlur={(e) => { const n = Math.max(0, Math.min(366, Math.round(Number(e.target.value) || 0))); if (n !== (s.defaultLeadDays ?? 21)) void saveSettings({ defaultLeadDays: n }); }} />
                  <span className="text-body text-ink-2">days ahead</span>
                </div>
              )}
            </SettingRow>
          </Section>

          <Section id="notifications" description="Turned on once on each device. What you are reminded of, and when, is the same on all of them.">
            <NotificationSettings />
          </Section>

          <Section id="checklists" description="The steps every new task of a type starts with. A schedule can have its own instead.">
            {repo.current ? <Templates value={s.checklistTemplates ?? {}} onSave={(checklistTemplates) => void saveSettings({ checklistTemplates }, 'Template saved')} />
              : <p className="px-[18px] py-3.5 text-small text-ink-3">Available after the database update at the top of this page.</p>}
          </Section>

          <Section id="files">
            <SettingRow label="Import tasks" hint="From a deadline list in Excel or CSV. You check everything first, and importing the same file again only adds what is new. You can also drop a file anywhere in Ledger.">
              <Button onClick={() => ui.openImport()}><FileSpreadsheet /> Import from Excel…</Button>
            </SettingRow>
            <SettingRow label="Backup" hint="Everything in this workspace in one file, and all it takes to restore it. Save one regularly.">
              <Button onClick={exportJson}><Download /> {IS_ARTIFACT ? 'Copy backup' : 'Download backup'}</Button>
            </SettingRow>
            <SettingRow label="Tasks as a spreadsheet" hint="Every task with its client, dates, status and notes, as CSV.">
              <Button onClick={exportCsv}><Download /> {IS_ARTIFACT ? 'Copy tasks' : 'Export tasks'}</Button>
            </SettingRow>
            <SettingRow label="Restore a backup" hint={empty ? 'Clients, schedules, pauses, tasks and reviews come back as they were.' : 'Only into an empty workspace. Erase everything first (at the bottom of this page) if you mean to replace it.'}>
              <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
              <Button disabled={!empty} onClick={() => file.current?.click()}><Upload /> Restore…</Button>
            </SettingRow>
          </Section>

          <Section id="data">
            <SettingRow label="Storage" hint={repo.mode === 'supabase' ? 'Supabase database, protected by row level security.' : 'Demo mode: fictional data in this browser only. Not backed up or synced.'}>
              {(repo.mode === 'demo' || empty) && (
                <div className="flex flex-wrap gap-2">
                  {repo.mode === 'supabase' && empty && <Button onClick={() => setConfirm('seed')}><Database /> Load fictional demo data</Button>}
                  {repo.mode === 'demo' && supabaseConfigured && <Button onClick={() => { setDemoChoice(false); location.reload(); }}>Leave demo mode</Button>}
                  {repo.mode === 'demo' && <Button onClick={() => setConfirm('reset-demo')}><RotateCcw /> Reset demo data</Button>}
                </div>
              )}
            </SettingRow>
            {repo.mode === 'supabase' && (
              <SettingRow label="Signed in" hint={email} inline><Button onClick={() => void supabase().auth.signOut().then(() => location.reload())}><LogOut /> Sign out</Button></SettingRow>
            )}
            <SettingRow label="Recurring tasks" hint={lastGeneration ? (
              <span className="num inline-flex items-start gap-1.5">
                {lastGeneration.error ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-danger" /> : <Check className="mt-0.5 size-3.5 shrink-0 text-ok" strokeWidth={2.5} />}
                <span>Last created {formatTimestamp(lastGeneration.at)}, {lastGeneration.created ? `${lastGeneration.created} new` : 'nothing new'}{lastGeneration.error && <span className="text-danger">. {lastGeneration.error}</span>}</span>
              </span>
            ) : 'Created from your schedules when Ledger opens, and every night.'}>
              <Button onClick={() => void run((r) => r.generate(), { success: (n) => (n ? `${n} task${n === 1 ? '' : 's'} created` : 'Everything is up to date') })}><RefreshCw /> Run generation now</Button>
            </SettingRow>
            {!IS_ARTIFACT && <InstallApp />}
            <SettingRow label="In this workspace" hint={<span className="num">{formatCount(snap.clients.length)} clients · {formatCount(snap.schedules.length)} schedules · {formatCount(snap.occurrences.length)} tasks</span>} />
            <SettingRow label="Version" inline><span className="num text-small text-ink-3">{__BUILD__}</span></SettingRow>
          </Section>

          <Card as="section" aria-label="Erase all data">
            <SettingRow label={<span className="text-danger">Erase all data</span>} hint="Every client, schedule, task and history entry in this workspace. Download a backup first. Home Memory and Post are not affected.">
              <Button className="!text-danger" onClick={() => { setEraseText(''); setConfirm('erase'); }}><Trash2 /> Erase all data…</Button>
            </SettingRow>
          </Card>
        </div>
      </div>

      <Confirm open={confirm === 'erase'} onOpenChange={(o) => !o && setConfirm(null)} title="Erase everything in this workspace?" confirmLabel="Erase all data"
        body={<>This can’t be undone. Type <strong>ERASE</strong> to confirm.</>}
        disabled={eraseText !== 'ERASE'} onConfirm={() => run((r) => r.erase(), { success: 'Workspace erased' })}>
        <Input className="mt-3" aria-label="Type ERASE to confirm" value={eraseText} onChange={(e) => setEraseText(e.target.value)} placeholder="ERASE" />
      </Confirm>
      <Confirm open={confirm === 'seed'} onOpenChange={(o) => !o && setConfirm(null)} tone="primary" title="Load fictional demo data?" confirmLabel="Load demo data"
        body="Adds about 20 invented clients with schedules and tasks, so you can try everything. Erase it from here when you are ready to start for real."
        onConfirm={() => run(async (r) => { const b = toBackup(buildSeed(today)); // Keep the person's own settings (name, theme, layout, notes, views); only the demo's checklist templates are added.
          await r.restore({ ...b, workspace: { name: snap.workspace.name, timezone: snap.workspace.timezone,
            settings: { ...snap.workspace.settings, checklistTemplates: snap.workspace.settings.checklistTemplates ?? b.workspace.settings.checklistTemplates } } }); }, { generate: true, success: 'Demo data loaded' })} />
      <Confirm open={confirm === 'reset-demo'} onOpenChange={(o) => !o && setConfirm(null)} tone="primary" title="Reset the demo?" confirmLabel="Reset"
        body="Replaces everything in this browser’s demo with fresh fictional data."
        onConfirm={async () => { (repo as DemoRepo).reset(today); await reload(); }} />
    </Page>
  );
}

/** Shown while the database is on an older ledger.sql: which features wait for it, and how to run it. */
function DatabaseUpdate() {
  const { repo } = useStore();
  return (
    <Notice icon={AlertTriangle} tone="warn" title="Database update available">
      Run <code className="code">apps/ledger/supabase/ledger.sql</code> again in Supabase → SQL Editor to turn on {repo.flow ? 'Årsoppgjør, the year-end planner' : repo.notify ? 'Årsoppgjør, steps that follow each other (chains) and setting time aside for tasks in the calendar'
        : repo.meetings ? 'notifications with Ledger closed, chains of steps, time set aside for tasks and Årsoppgjør'
        : repo.current ? 'meetings in the calendar and phone/PC notifications' : <>meetings, notifications, checklists,
      “waiting since”, client contacts and documents, and holiday-aware due dates</>}. It only adds to Ledger’s own tables; Home Memory and Post
      are not touched, and nothing you have is changed.
    </Notice>
  );
}

/** Every type of task on the left with how many steps it has; the chosen one's steps on the right. */
function Templates({ value, onSave }: { value: Partial<Record<TaskType, string[]>>; onSave: (v: Partial<Record<TaskType, string[]>>) => void }) {
  const [type, setType] = useState<TaskType>('bookkeeping');
  return (
    <div className="sm:flex">
      <div className="border-line p-2 max-sm:hidden sm:w-[196px] sm:shrink-0 sm:border-r" role="tablist" aria-label="Task type" aria-orientation="vertical" onKeyDown={arrowKeys('[role=tab]', true)}>
        {TASK_TYPES.map((t) => (
          <button key={t} type="button" role="tab" id={`template-${t}`} aria-selected={type === t} aria-controls="template-steps" tabIndex={type === t ? 0 : -1} onClick={() => setType(t)}
            className={cn('flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-body transition-colors', type === t ? 'bg-hover font-medium' : 'text-ink-2 hover:bg-hover/70 hover:text-ink')}>
            <span aria-hidden className="h-3.5 w-[3px] rounded-full" style={{ background: typeColor(t) }} />{TYPE_LABEL[t]}
            {!!value[t]?.length && <span className="num ml-auto text-small font-normal text-ink-3">{value[t]!.length}</span>}
          </button>
        ))}
      </div>
      <div className="px-[18px] pt-3.5 sm:hidden">
        <Select aria-label="Task type" value={type} onChange={(e) => setType(e.target.value as TaskType)}>
          {TASK_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}{value[t]?.length ? ` (${value[t]!.length})` : ''}</option>)}
        </Select>
      </div>
      <div id="template-steps" role="tabpanel" aria-label={`${TYPE_LABEL[type]} checklist`} className="min-w-0 flex-1 px-[18px] py-3.5">
        <TemplateEditor key={type} lines={value[type]} label={`${TYPE_LABEL[type]} checklist`} onChange={(lines) => onSave({ ...value, [type]: lines })} />
      </div>
    </div>
  );
}

function TemplateEditor({ lines, label, onChange }: { lines: string[] | undefined; label: string; onChange: (lines: string[]) => void }) {
  // Items keep their ids while you edit; only the text is stored.
  const [items, setItems] = useState(() => fromLines(lines));
  return <ChecklistEditor template items={items} label={label} onChange={(next) => { setItems(next); onChange(next.map((i) => i.text)); }} />;
}

function InstallApp() {
  const toast = useToast();
  const [, force] = useState(0);
  useEffect(() => onInstallChange(() => force((n) => n + 1)), []);
  if (isInstalled()) return <SettingRow label="Installed as an app" inline><Check className="size-4 text-ok" strokeWidth={2.5} aria-label="Yes" /></SettingRow>;
  if (canPromptInstall()) {
    return (
      <SettingRow label="Install as an app" hint="Its own window and its own icon, with the same data.">
        <Button onClick={() => void promptInstall().then((ok) => ok && toast.show('Ledger is installed. Open it from your apps or home screen.'))}><Download /> Install Ledger</Button>
      </SettingRow>
    );
  }
  return (
    <SettingRow label="Install as an app" hint={<>On iPhone or iPad: Safari → Share → <span className="text-ink-2">Add to Home Screen</span>. On a computer: the install icon at the right of the address bar in Chrome or Edge. It opens in its own window, with the same data.</>} />
  );
}
