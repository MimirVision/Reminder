// One client's year-end: the steps with their dates (and last year's), its profile and planned week, the checklist,
// the season's documents, a draft protocol for the general meeting, and notes, including one for next year.
import { useRef, useState, type ReactNode } from 'react';
import { Building2, CalendarCheck, Check, ChevronDown, ClipboardCopy, Download, ExternalLink, Lightbulb, MinusCircle, Trash2, X } from 'lucide-react';
import { IS_ARTIFACT } from '../../data/config';
import { useStore } from '../../data/store';
import { isISODate, startOfWeek, isoWeek, addDays, type ISODate } from '../../lib/dates';
import { profileDifferences, profileFromRegistry, readRegistry } from '../../lib/brreg';
import { downloadText } from '../../lib/download';
import { formatDate } from '../../lib/format';
import type { Client } from '../../lib/types';
import {
  checklistFor, defaultHours, FORMS, PHASES, PROFILE_FLAGS, seasonFor, type CompanyForm, type PhaseKey, type YearEndData,
} from '../../lib/yearEnd';
import { gfProtocol } from '../../lib/yearEndTexts';
import { Link } from '../../router';
import { ClientAvatar } from '../../ui/avatar';
import { Button, buttonCls, IconButton } from '../../ui/button';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { useDraft } from '../../ui/draft';
import { Field, Input, Select, Textarea } from '../../ui/field';
import { Bar, Ring } from '../../ui/meter';
import { Sheet, SheetClose } from '../../ui/overlay';
import { EmptyState } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { newItemId } from '../Checklist';
import { daysText, DueLine, FormPill, RISK_LABEL, StateMark, STATE_LABEL, urgency } from './bits';
import { DocChecklist, ImportDocsDialog, TickBox, type ImportTab } from './DocList';
import { RequestWizard } from './Documents';
import { StepEditor } from './Matrix';
import { StrayList } from './Stray';
import { useSeason, type Season, type SeasonRow } from './useSeason';
import { ReadyBanner } from './Queue';

export function ClientSeasonSheet({ season, row: chosen, onOpenChange }: { season: Season; row: SeasonRow | null; onOpenChange: (o: boolean) => void }) {
  // While it slides away it goes on showing the client, instead of an empty panel leaving.
  const last = useRef<string | undefined>(undefined);
  if (chosen) last.current = chosen.client.id;
  const row = chosen ?? season.rows.find((r) => r.client.id === last.current) ?? null;
  return (
    <Sheet open={!!chosen} onOpenChange={onOpenChange} title={row ? `Årsoppgjør ${season.year}: ${row.client.name}` : 'Årsoppgjør'} width="w-[min(640px,100vw)]">
      {row && <>
        <div className="flex h-[60px] shrink-0 items-center gap-3 border-b border-line pr-3 pl-5">
          <ClientAvatar id={row.client.id} name={row.client.name} size="md" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2"><span className="truncate text-title font-semibold">{row.client.name}</span><FormPill form={row.data.profile.form} audited={row.data.profile.audited} /></p>
            <p className="text-caption text-ink-3">Årsoppgjør {season.year}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link to={`/clients/${row.client.id}`} className="inline-flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink" title="Open the client" aria-label="Open the client"><ExternalLink className="size-4" /></Link>
            <SheetClose asChild><IconButton label="Close"><X /></IconButton></SheetClose>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-6"><ClientSeasonBody key={row.client.id} season={season} row={row} /></div>
      </>}
    </Sheet>
  );
}

function Section({ title, aside, children, open: initial = true }: { title: string; aside?: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="border-t border-line first:border-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="group flex h-12 w-full items-center gap-2.5 text-left">
        <h3 className="text-title font-semibold">{title}</h3>
        {aside && <span className="num text-small text-ink-3">{aside}</span>}
        <ChevronDown aria-hidden className={cn('ml-auto size-4 text-ink-3 transition-transform group-hover:text-ink', !open && '-rotate-90')} />
      </button>
      {open && <div className="pb-5">{children}</div>}
    </section>
  );
}

export function ClientSeasonBody({ season, row }: { season: Season; row: SeasonRow }) {
  const { today } = useStore();
  const toast = useToast();
  const { client, data, views, prev } = row;
  const [openStep, setOpenStep] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [importing, setImporting] = useState<ImportTab | null>(null);
  const set = (fn: (d: YearEndData) => YearEndData) => season.update(client, fn);
  const prevNote = prev?.data.nextYear.trim();

  const checklist = checklistFor(data);
  const isCompany = data.profile.form === 'AS' || data.profile.form === 'SA';
  const registry = readRegistry(client.registry);
  const registryDiff = registry ? profileDifferences(data.profile, registry) : [];

  return (
    <div className="flex flex-col">
      {prevNote && (
        <div className="mb-3 flex gap-2.5 rounded-lg bg-warn-soft px-3.5 py-3">
          <Lightbulb className="mt-px size-4 shrink-0 text-warn" aria-hidden />
          <div className="min-w-0">
            <p className="text-small font-semibold text-warn" lang="nb">Husk fra i fjor</p>
            <p className="mt-0.5 text-body whitespace-pre-wrap text-ink" lang="nb">{prevNote}</p>
          </div>
        </div>
      )}

      <ReadyBanner season={season} row={row} />

      <div className="mb-2 flex items-center gap-4 pt-1 pb-3">
        <Ring value={row.progress.done} total={row.progress.total} size={60}>
          <span className="num text-small font-semibold">{row.progress.done}/{row.progress.total}</span>
        </Ring>
        <div className="min-w-0">
          <p className={cn('text-body font-medium', row.risk.level === 'late' ? 'text-danger' : row.risk.level === 'watch' ? 'text-warn' : 'text-ink')}>{RISK_LABEL[row.risk.level]}</p>
          {row.next && <p className="mt-0.5 text-small text-ink-2">Next: <span lang="nb">{row.next.def.short}</span>, <span className="num">{daysText(row.next.daysLeft)}</span></p>}
          {row.risk.reasons.length > 0 && <p className="mt-0.5 text-small text-ink-3">{sentence(row.risk.reasons.map((r) => r.kind === 'docs' ? `documents awaited ${r.days} days` : r.kind === 'plan' ? `planned to finish ${r.days} days after the target` : r.kind === 'overdue' ? `${r.key ? viewShort(views, r.key) : ''} ${r.days} days late` : `${r.key ? viewShort(views, r.key) : ''} due in ${r.days} days`).join(', '))}</p>}
        </div>
      </div>

      <Section title="Steps">
        <ol className="relative flex flex-col">
          {views.map((v, i) => {
            const last = prev?.views.find((x) => x.key === v.key)?.doneOn ?? null;
            const isOpen = openStep === v.key;
            return (
              <li key={v.key} className="relative pl-8">
                {i < views.length - 1 && <span className={cn('absolute top-[30px] -bottom-1.5 left-[8px] w-[2px] rounded-full', v.state === 'done' ? 'bg-ok/40' : 'bg-line')} aria-hidden />}
                <StateMark view={v} className="absolute top-2 left-0" />
                <button onClick={() => setOpenStep(isOpen ? null : v.key)} aria-expanded={isOpen} className={cn('-mx-1.5 flex w-[calc(100%+0.75rem)] flex-wrap items-baseline gap-x-3 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-hover/60', isOpen && 'bg-hover/60')}>
                  {/* On a phone the dates always go under the step, so they line up down the list. */}
                  <span className={cn('text-body font-medium max-sm:w-full', v.state === 'done' || v.state === 'na' ? 'text-ink-2' : 'text-ink')}>{v.label}</span>
                  <span className="flex items-center gap-2 sm:ml-auto">
                    {v.state === 'done' ? <span className="num text-small text-ok">{v.doneOn ? formatDate(v.doneOn) : STATE_LABEL.done}</span>
                      : v.state === 'na' ? <span className="text-small text-ink-3">{STATE_LABEL.na}</span>
                        : <><DueLine view={v} /><span className={cn('num text-caption', urgency(v) === 'overdue' ? 'text-danger' : urgency(v) === 'soon' ? 'text-warn' : 'text-ink-3')}>{daysText(v.daysLeft)}</span></>}
                  </span>
                  {(last || v.tasks.length > 0 || v.note) && (
                    <span className="text-caption text-ink-3 max-sm:ml-auto sm:w-full">
                      {sentence([v.tasks.length ? `${v.tasks.length} task${v.tasks.length === 1 ? '' : 's'}` : '', last ? `last year ${formatDate(last)}` : '', v.note].filter(Boolean).join(' · '))}
                    </span>
                  )}
                </button>
                {isOpen && <div className="mt-1 mb-3 rounded-lg border border-line bg-surface p-3.5 shadow-soft"><StepEditor season={season} client={client} view={v} prevOn={last} compact /></div>}
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title="Profile and plan">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={data.profile.form} aria-label="Company form" className="w-full sm:w-64" onChange={(e) => void set((d) => ({ ...d, profile: { ...d.profile, form: e.target.value as CompanyForm } }))}>
              {FORMS.map((f) => <option key={f.value} value={f.value}>{f.label} · {f.long}</option>)}
            </Select>
            {PROFILE_FLAGS.map((f) => {
              const on = data.profile[f.key];
              return (
                <button key={f.key} role="switch" aria-checked={on} title={f.hint} onClick={() => void set((d) => ({ ...d, profile: { ...d.profile, [f.key]: !on } }))}
                  className={cn('inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-small font-medium transition-colors', on ? 'border-transparent bg-accent-soft text-accent-ink' : 'border-line-strong bg-surface text-ink-3 hover:border-control hover:text-ink')}>
                  {on && <Check className="size-3.5" strokeWidth={2.5} aria-hidden />}{f.label}
                </button>
              );
            })}
          </div>
          {registryDiff.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-accent-soft px-3 py-2.5 text-small text-ink-2">
              <Building2 className="size-4 shrink-0 text-accent" aria-hidden />
              <span>Enhetsregisteret ({formatDate(registry!.fetchedOn)}) says: {registryDiff.join(', ')}</span>
              <button className="font-medium text-accent hover:underline" onClick={() => void set((d) => ({ ...d, profile: profileFromRegistry(d.profile, registry!) }))}>Use these</button>
            </div>
          )}
          <StrayList season={season} rows={[row]} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Hours">{(p) => (
              <Input {...p} type="number" min={0} max={500} step={0.5} value={data.estHours ?? ''} placeholder={String(defaultHours(data.profile))} className="num"
                onChange={(e) => void set((d) => ({ ...d, estHours: e.target.value === '' ? null : Math.max(0, Math.min(500, Number(e.target.value))) }))} />
            )}</Field>
            <Field label="Planned week">{(p) => (
              <Input {...p} type="date" value={data.plannedWeek ?? ''} className="num" onChange={(e) => void set((d) => ({ ...d, plannedWeek: isISODate(e.target.value) ? startOfWeek(e.target.value) : null }))} />
            )}</Field>
            <Field label="Weeks">{(p) => (
              <Select {...p} value={data.planWeeks} onChange={(e) => void set((d) => ({ ...d, planWeeks: Number(e.target.value) }))}>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            )}</Field>
            {isCompany && (
              <Field label={data.profile.form === 'SA' ? 'Årsmøte' : 'General meeting'}>{(p) => (
                <Input {...p} type="date" value={data.gfDate ?? ''} className="num" onChange={(e) => void set((d) => ({ ...d, gfDate: isISODate(e.target.value) ? e.target.value : null }))} />
              )}</Field>
            )}
          </div>
          {data.plannedWeek && <p className="text-small text-ink-3">Week {isoWeek(data.plannedWeek).week}{data.planWeeks > 1 ? `–${isoWeek(addDays(data.plannedWeek, 7 * (data.planWeeks - 1))).week}` : ''}: {formatDate(data.plannedWeek)} to {formatDate(addDays(data.plannedWeek, 7 * data.planWeeks - 3))}</p>}
        </div>
      </Section>

      <Section title="Checklist" aside={`${row.checklist.done}/${row.checklist.total}`}>
        <ChecklistEditor season={season} client={client} data={data} rows={checklist} today={today} />
      </Section>

      <Section title="Documents" aside={row.docs.total ? `${row.docs.done}/${row.docs.total}` : undefined}>
        <DocChecklist season={season} client={client} items={row.docItems} onAsk={() => setAsking(true)} onImport={(tab = 'paste') => setImporting(tab)} />
      </Section>

      {isCompany && (
        <Section title={data.profile.form === 'SA' ? 'Årsmøte protocol' : 'General meeting protocol'} open={false}>
          <Protocol season={season} row={row} onCopy={() => toast.show('Draft copied')} />
        </Section>
      )}

      <Section title="Notes">
        <div className="flex flex-col gap-4">
          <NoteField label="This season" value={data.notes} placeholder="Questions for the client, things to check, agreements…" onSave={(v) => set((d) => ({ ...d, notes: v }))} />
          <NoteField label="Husk til neste år" hint="Shown at the top next season, and when it is set up." value={data.nextYear} placeholder="What to do differently next time" onSave={(v) => set((d) => ({ ...d, nextYear: v }))} />
        </div>
      </Section>

      <div className="border-t border-line pt-4">
        <Button size="sm" variant="ghost" className="-ml-2.5" onClick={() => void set((d) => ({ ...d, inScope: false })).then((ok) => ok && toast.show(`${client.name} is left out of the ${season.year} season`, { undo: () => { void season.update(client, (d) => ({ ...d, inScope: true })); } }))}>
          <MinusCircle /> Leave out of this season
        </Button>
      </div>
      <RequestWizard season={season} clientIds={[client.id]} open={asking} onOpenChange={setAsking} />
      <ImportDocsDialog season={season} client={client} items={row.docItems} tab={importing} onOpenChange={(o) => !o && setImporting(null)} onAsk={() => setAsking(true)} />
    </div>
  );
}

const sentence = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const viewShort = (views: SeasonRow['views'], key: string) => views.find((v) => v.key === key)?.def.short ?? '';

function NoteField({ label, hint, value, placeholder, onSave }: { label: string; hint?: string; value: string; placeholder: string; onSave: (v: string) => Promise<boolean> }) {
  const draft = useDraft(value, onSave);
  return <Field label={label} hint={hint}>{(p) => <Textarea {...p} {...draft} rows={3} maxLength={5000} placeholder={placeholder} />}</Field>;
}

function DraftInput({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => Promise<boolean> }) {
  const draft = useDraft(value, onSave);
  return <Field label={label}>{(p) => <Input {...p} {...draft} placeholder={placeholder} />}</Field>;
}

function ChecklistEditor({ season, client, data, rows, today }: { season: Season; client: Client; data: YearEndData; rows: ReturnType<typeof checklistFor>; today: ISODate }) {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<PhaseKey>('report');
  const set = (fn: (d: YearEndData) => YearEndData) => season.update(client, fn);
  const toggle = (r: (typeof rows)[number], patch: { done?: boolean; na?: boolean }) => set((d) => {
    if (r.custom) return { ...d, custom: d.custom.map((c) => (c.id === r.id ? { ...c, done: !!patch.done, on: patch.done ? today : null } : c)) };
    const cur = d.checklist[r.id] ?? {};
    const next = { ...cur, ...patch, on: patch.done ? today : patch.done === false ? null : cur.on ?? null };
    return { ...d, checklist: { ...d.checklist, [r.id]: next } };
  });
  const add = () => {
    const t = text.trim().slice(0, 300);
    if (!t || data.custom.length >= 60) return;
    setText('');
    void set((d) => ({ ...d, custom: [...d.custom, { id: newItemId(), text: t, phase, done: false, on: null }] }));
  };
  return (
    <div className="flex flex-col gap-4">
      {PHASES.map((p) => {
        const items = rows.filter((r) => r.phase === p.key);
        if (!items.length) return null;
        const live = items.filter((r) => !r.na), done = live.filter((r) => r.done).length;
        return (
          <div key={p.key}>
            <div className="flex items-baseline gap-2 border-b border-line pb-1.5">
              <h4 className="text-small font-semibold" lang="nb">{p.label}</h4>
              <span className="truncate text-caption text-ink-3">{p.hint}</span>
              <span className="num ml-auto shrink-0 text-caption text-ink-3">{done}/{live.length}</span>
              <Bar value={done} total={live.length} tone="ok" className="!h-1 w-14 shrink-0 self-center" />
            </div>
            <ul className="divide-y divide-line/60">
              {items.map((r) => (
                <li key={r.id} className="group flex items-start gap-2.5 py-2">
                  <TickBox checked={r.done} disabled={r.na} label={r.text} onClick={() => void toggle(r, { done: !r.done })} />
                  <span className={cn('min-w-0 flex-1 text-body leading-snug', (r.done || r.na) && 'text-ink-3', r.na && 'line-through')} lang="nb">{r.text}</span>
                  {r.on && r.done && <span className="num text-caption text-ink-3">{formatDate(r.on)}</span>}
                  {r.custom
                    ? <IconButton size="sm" label={`Remove ${r.text}`} className="-my-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100" onClick={() => void set((d) => ({ ...d, custom: d.custom.filter((c) => c.id !== r.id) }))}><Trash2 /></IconButton>
                    : <button onClick={() => void toggle(r, { na: !r.na, done: false })} className="text-caption text-ink-3 opacity-0 group-hover:opacity-100 hover:text-ink focus-visible:opacity-100 [@media(hover:none)]:opacity-100">{r.na ? 'Applies' : 'N/A'}</button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} placeholder="Add your own item" aria-label="Add your own checklist item" className="!w-auto min-w-[200px] flex-1" />
        <Select value={phase} onChange={(e) => setPhase(e.target.value as PhaseKey)} aria-label="Phase" className="w-52">
          {PHASES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </Select>
        <Button onClick={add} disabled={!text.trim()}>Add</Button>
      </div>
    </div>
  );
}

function Protocol({ season, row, onCopy }: { season: Season; row: SeasonRow; onCopy: () => void }) {
  const { data, client } = row;
  const set = (patch: Partial<YearEndData['gf']>) => season.update(client, (d) => ({ ...d, gf: { ...d.gf, ...patch } }));
  const text = gfProtocol({ name: client.name, form: data.profile.form === 'SA' ? 'SA' : 'AS', year: season.year, date: data.gfDate, place: data.gf.place, chair: data.gf.chair,
    dividend: data.gf.dividend, withoutMeeting: data.gf.withoutMeeting, audited: data.profile.audited });
  const field = (k: 'chair' | 'place' | 'dividend', label: string, placeholder: string) => (
    <DraftInput label={label} value={data.gf[k]} placeholder={placeholder} onSave={(v) => set({ [k]: v })} />
  );
  const download = () => downloadText(`Protokoll ${client.name} ${season.year}.txt`, text);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {field('chair', 'Chair', 'Navn')}
        {field('place', 'Place', 'Sted')}
        {field('dividend', 'Dividend', 'f.eks. NOK 100 000')}
      </div>
      <label className="flex items-center gap-2 text-small text-ink-2">
        <input type="checkbox" checked={data.gf.withoutMeeting} onChange={(e) => void set({ withoutMeeting: e.target.checked })} />
        Held without a meeting (decided in writing)
      </label>
      <pre className="max-h-72 overflow-auto rounded-lg bg-sunken p-3.5 text-small leading-relaxed whitespace-pre-wrap text-ink-2" lang="nb">{text}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void navigator.clipboard.writeText(text).then(onCopy)}><ClipboardCopy /> Copy</Button>
        {!IS_ARTIFACT && <Button size="sm" variant="ghost" onClick={download}><Download /> Download</Button>}
        <span className="text-caption text-ink-3">A draft: adapt it to the articles of association before it is signed.</span>
      </div>
    </div>
  );
}

/** The Årsoppgjør tab on a client's page: this season's year-end for the client, or a way to bring it in. */
export function ClientYearEnd({ client }: { client: Client }) {
  const { today } = useStore();
  const season = useSeason(seasonFor(today));
  const row = season.rows.find((r) => r.client.id === client.id);
  const add = () => season.update(client, (d) => ({ ...d, inScope: true }));
  if (row) {
    return (
      <Card className="max-w-3xl px-5 pt-4 pb-5">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-title font-semibold">Årsoppgjør {season.year}</h2>
          <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />
          <Link to={`/year-end?client=${client.id}`} className="ml-auto text-small font-medium text-accent hover:underline">See the whole season</Link>
        </div>
        <ClientSeasonBody season={season} row={row} />
      </Card>
    );
  }
  const excluded = season.excluded.some((x) => x.client.id === client.id);
  return (
    <Card>
      <EmptyState icon={CalendarCheck}
        title={excluded ? `Left out of the ${season.year} season` : season.started ? `Not in the ${season.year} season` : `The ${season.year} season isn’t set up yet`}
        body={season.started
          ? 'Add the client to follow its year-end here: every step with its deadline, the documents to ask for, a checklist and the general meeting.'
          : 'Set up the season once for all your clients, and each client’s year-end shows here.'}
        action={season.started
          ? client.status === 'active' && <Button onClick={() => void add()}>Add to the {season.year} season</Button>
          : <Link to="/year-end" className={buttonCls('secondary')}>Set up the season</Link>} />
    </Card>
  );
}
