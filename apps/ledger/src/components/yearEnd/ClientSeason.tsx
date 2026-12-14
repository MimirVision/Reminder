// One client's year-end: the steps with their dates (and last year's), its profile and planned week, the checklist,
// the season's documents, a draft protocol for the general meeting, and notes, including one for next year.
import { useState, type ReactNode } from 'react';
import { Building2, Check, ChevronDown, ClipboardCopy, Download, ExternalLink, FileText, Lightbulb, ListChecks, Mail, MinusCircle, Plus, Trash2, X } from 'lucide-react';
import { IS_ARTIFACT } from '../../data/config';
import { useStore } from '../../data/store';
import { isISODate, startOfWeek, isoWeek, addDays, type ISODate } from '../../lib/dates';
import { profileDifferences, profileFromRegistry, readRegistry } from '../../lib/brreg';
import { downloadText } from '../../lib/download';
import { formatDate } from '../../lib/format';
import type { Client, ClientDocument } from '../../lib/types';
import {
  checklistFor, defaultHours, FORMS, PHASES, PROFILE_FLAGS, seasonFor, type CompanyForm, type PhaseKey, type YearEndData,
} from '../../lib/yearEnd';
import { gfProtocol } from '../../lib/yearEndTexts';
import { Link } from '../../router';
import { Button, IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Input, Textarea } from '../../ui/field';
import { Sheet, SheetClose } from '../../ui/overlay';
import { useToast } from '../../ui/toast';
import { newItemId } from '../Checklist';
import { Bar, daysText, DueLine, FormPill, ProgressRing, RISK_LABEL, RiskDot, StateMark, STATE_LABEL, urgency } from './bits';
import { RequestWizard, seasonDocs, useAddYearEndList } from './Documents';
import { StepEditor } from './Matrix';
import { StrayList } from './Stray';
import { useSeason, type Season, type SeasonRow } from './useSeason';

export function ClientSeasonSheet({ season, row, onOpenChange }: { season: Season; row: SeasonRow | null; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={!!row} onOpenChange={onOpenChange} title={row ? `Årsoppgjør ${season.year}: ${row.client.name}` : 'Årsoppgjør'} width="w-[min(640px,100vw)]">
      {row && <>
        <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-line px-4">
          <RiskDot level={row.risk.level} />
          <span className="min-w-0 truncate text-[14px] font-semibold">{row.client.name}</span>
          <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />
          <span className="ml-auto text-[12px] text-ink-3">Årsoppgjør {season.year}</span>
          <Link to={`/clients/${row.client.id}`} className="inline-flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink" title="Open the client" aria-label="Open the client"><ExternalLink className="size-4" /></Link>
          <SheetClose asChild><IconButton label="Close"><X /></IconButton></SheetClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4"><ClientSeasonBody season={season} row={row} /></div>
      </>}
    </Sheet>
  );
}

function Section({ title, icon: Icon, aside, children, open: initial = true }: { title: string; icon: typeof Check; aside?: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="border-b border-line py-4 first:pt-1 last:border-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <Icon className="size-4 text-ink-3" />
        <h3 className="flex-1 text-[13px] font-semibold">{title}</h3>
        {aside}
        <ChevronDown className={cn('size-4 text-ink-3 transition-transform', !open && '-rotate-90')} />
      </button>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}

export function ClientSeasonBody({ season, row }: { season: Season; row: SeasonRow }) {
  const { run, today } = useStore();
  const toast = useToast();
  const { client, data, views, prev } = row;
  const [openStep, setOpenStep] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const addList = useAddYearEndList(season);
  const set = (fn: (d: YearEndData) => YearEndData) => season.update(client, fn);
  const prevNote = prev?.data.nextYear.trim();

  const checklist = checklistFor(data);
  const { docs, missing } = seasonDocs(client, data, season.year);
  const isCompany = data.profile.form === 'AS' || data.profile.form === 'SA';
  const registry = readRegistry(client.registry);
  const registryDiff = registry ? profileDifferences(data.profile, registry) : [];

  const toggleDoc = (d: ClientDocument) => run((r) => r.updateClient(client.id, {
    documents: (client.documents ?? []).map((x) => (x.id === d.id ? { ...x, received: !x.received, receivedOn: x.received ? null : today } : x)),
  }), { success: d.received ? 'Marked as outstanding' : `Received: ${d.text}` });

  return (
    <div className="flex flex-col">
      {prevNote && (
        <div className="mb-3 flex gap-3 rounded-xl border border-warn/30 bg-warn-soft px-3.5 py-3">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" />
          <div className="min-w-0">
            <p className="text-[11.5px] font-semibold tracking-wide text-warn uppercase">Husk fra i fjor</p>
            <p className="mt-0.5 text-[13px] whitespace-pre-wrap text-ink">{prevNote}</p>
          </div>
        </div>
      )}

      <div className="mb-1 flex items-center gap-4 py-2">
        <ProgressRing ratio={row.progress.ratio} size={64} stroke={7}>
          <span className="num text-[13px] font-semibold">{row.progress.done}/{row.progress.total}</span>
        </ProgressRing>
        <div className="min-w-0 text-[12.5px] text-ink-2">
          <p><span className="font-medium text-ink">{RISK_LABEL[row.risk.level]}</span>{row.next && <> · next: {row.next.def.short} {daysText(row.next.daysLeft)}</>}</p>
          {row.risk.reasons.length > 0 && <p className="mt-0.5 text-[12px] text-ink-3">{row.risk.reasons.map((r) => r.kind === 'docs' ? `documents awaited ${r.days} days` : r.kind === 'plan' ? `planned to finish ${r.days} days after the target` : r.kind === 'overdue' ? `${r.key ? viewShort(views, r.key) : ''} ${r.days} days late` : `${r.key ? viewShort(views, r.key) : ''} due in ${r.days} days`).join(' · ')}</p>}
        </div>
      </div>

      <Section title="Steps" icon={ListChecks}>
        <ol className="relative flex flex-col">
          {views.map((v, i) => {
            const last = prev?.views.find((x) => x.key === v.key)?.doneOn ?? null;
            const isOpen = openStep === v.key;
            return (
              <li key={v.key} className="relative pl-8">
                {i < views.length - 1 && <span className={cn('absolute top-6 bottom-0 left-[8px] w-[2px]', v.state === 'done' ? 'bg-ok/40' : 'bg-line')} aria-hidden />}
                <StateMark view={v} className="absolute top-2 left-0" />
                <button onClick={() => setOpenStep(isOpen ? null : v.key)} aria-expanded={isOpen} className="flex w-full flex-wrap items-baseline gap-x-2 rounded-lg py-1.5 pr-1 text-left hover:bg-hover/60">
                  <span className={cn('text-[13px] font-medium', v.state === 'done' || v.state === 'na' ? 'text-ink-2' : 'text-ink')}>{v.label}</span>
                  <span className="ml-auto flex items-center gap-2">
                    {v.state === 'done' ? <span className="num text-[12px] text-ok">{v.doneOn ? formatDate(v.doneOn) : STATE_LABEL.done}</span>
                      : v.state === 'na' ? <span className="text-[12px] text-ink-3">{STATE_LABEL.na}</span>
                        : <><DueLine view={v} /><span className={cn('num text-[11.5px]', urgency(v) === 'overdue' ? 'text-danger' : urgency(v) === 'soon' ? 'text-warn' : 'text-ink-3')}>{daysText(v.daysLeft)}</span></>}
                  </span>
                  {(last || v.tasks.length > 0 || v.note) && (
                    <span className="w-full text-[11.5px] text-ink-3">
                      {[v.tasks.length ? `${v.tasks.length} task${v.tasks.length === 1 ? '' : 's'}` : '', last ? `last year ${formatDate(last)}` : '', v.note].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </button>
                {isOpen && <div className="mb-2 rounded-xl border border-line bg-sunken/40 p-3"><StepEditor season={season} client={client} view={v} prevOn={last} compact /></div>}
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title="Profile and plan" icon={Lightbulb}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <select value={data.profile.form} aria-label="Company form" onChange={(e) => void set((d) => ({ ...d, profile: { ...d.profile, form: e.target.value as CompanyForm } }))}
              className="h-7 rounded-md border border-line-strong bg-surface px-1.5 text-[12.5px]">
              {FORMS.map((f) => <option key={f.value} value={f.value}>{f.label} · {f.long}</option>)}
            </select>
            {PROFILE_FLAGS.map((f) => {
              const on = data.profile[f.key];
              return (
                <button key={f.key} role="switch" aria-checked={on} title={f.hint} onClick={() => void set((d) => ({ ...d, profile: { ...d.profile, [f.key]: !on } }))}
                  className={cn('inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium transition-colors', on ? 'border-accent/40 bg-accent-soft text-accent-ink' : 'border-line-strong text-ink-3 hover:text-ink')}>
                  {on && <Check className="size-3" strokeWidth={3} />}{f.label}
                </button>
              );
            })}
          </div>
          {registryDiff.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-info-soft px-3 py-2 text-[12px] text-ink-2">
              <Building2 className="size-3.5 shrink-0 text-info" />
              <span>Enhetsregisteret ({formatDate(registry!.fetchedOn)}) says: {registryDiff.join(' · ')}</span>
              <button className="font-medium text-accent hover:underline" onClick={() => void set((d) => ({ ...d, profile: profileFromRegistry(d.profile, registry!) }))}>Use these</button>
            </div>
          )}
          <StrayList season={season} rows={[row]} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Hours
              <Input type="number" min={0} max={500} step={0.5} value={data.estHours ?? ''} placeholder={String(defaultHours(data.profile))} className="num"
                onChange={(e) => void set((d) => ({ ...d, estHours: e.target.value === '' ? null : Math.max(0, Math.min(500, Number(e.target.value))) }))} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Planned week
              <Input type="date" value={data.plannedWeek ?? ''} className="num" onChange={(e) => void set((d) => ({ ...d, plannedWeek: isISODate(e.target.value) ? startOfWeek(e.target.value) : null }))} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Weeks
              <select value={data.planWeeks} onChange={(e) => void set((d) => ({ ...d, planWeeks: Number(e.target.value) }))} className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[13px]">
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            {isCompany && (
              <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">{data.profile.form === 'SA' ? 'Årsmøte' : 'General meeting'}
                <Input type="date" value={data.gfDate ?? ''} className="num" onChange={(e) => void set((d) => ({ ...d, gfDate: isISODate(e.target.value) ? e.target.value : null }))} />
              </label>
            )}
          </div>
          {data.plannedWeek && <p className="text-[12px] text-ink-3">Week {isoWeek(data.plannedWeek).week}{data.planWeeks > 1 ? `–${isoWeek(addDays(data.plannedWeek, 7 * (data.planWeeks - 1))).week}` : ''}: {formatDate(data.plannedWeek)} to {formatDate(addDays(data.plannedWeek, 7 * data.planWeeks - 3))}</p>}
        </div>
      </Section>

      <Section title="Checklist" icon={Check} aside={<span className="num text-[11.5px] text-ink-3">{row.checklist.done}/{row.checklist.total}</span>}>
        <ChecklistEditor season={season} client={client} data={data} rows={checklist} today={today} />
      </Section>

      <Section title="Documents" icon={FileText} aside={<span className="num text-[11.5px] text-ink-3">{docs.filter((d) => d.received).length}/{docs.length}</span>}>
        {docs.length ? (
          <ul className="flex flex-col">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center gap-2.5 py-1.5">
                <button role="checkbox" aria-checked={d.received} aria-label={`${d.received ? 'Mark as outstanding' : 'Mark as received'}: ${d.text}`} onClick={() => void toggleDoc(d)}
                  className={cn('flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors', d.received ? 'border-ok bg-ok text-white' : 'border-line-strong hover:border-ok')}>
                  {d.received && <Check className="size-3" strokeWidth={3} />}
                </button>
                <span className={cn('min-w-0 flex-1 text-[12.5px]', d.received && 'text-ink-3')}>{d.text}</span>
                <span className="num shrink-0 text-[11.5px] text-ink-3">{d.received ? (d.receivedOn ? formatDate(d.receivedOn) : '') : d.requestedOn ? `asked ${formatDate(d.requestedOn)}` : 'not asked'}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-[12.5px] text-ink-3">No documents for this season yet. The list from its profile has {missing.length} items.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {missing.length > 0 && <Button size="sm" variant="ghost" onClick={() => void addList(client)}><Plus /> Add {docs.length ? `${missing.length} more from the list` : 'the year-end list'}</Button>}
          {docs.some((d) => !d.received) || !docs.length ? <Button size="sm" onClick={() => setAsking(true)}><Mail /> {docs.some((d) => d.requestedOn) ? 'Remind by email' : 'Ask by email'}</Button> : null}
        </div>
      </Section>

      {isCompany && (
        <Section title={data.profile.form === 'SA' ? 'Årsmøte protocol' : 'General meeting protocol'} icon={ClipboardCopy} open={false}>
          <Protocol season={season} row={row} onCopy={() => toast.show('Draft copied')} />
        </Section>
      )}

      <Section title="Notes" icon={Lightbulb}>
        <div className="flex flex-col gap-3">
          <NoteField label="This season" value={data.notes} placeholder="Questions for the client, things to check, agreements…" onSave={(v) => set((d) => ({ ...d, notes: v }))} />
          <NoteField label="Husk til neste år" hint="Shown at the top next season, and when it is set up." value={data.nextYear} placeholder="What to do differently next time" onSave={(v) => set((d) => ({ ...d, nextYear: v }))} />
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-2 pt-4">
        <Button size="sm" variant="ghost" onClick={() => void set((d) => ({ ...d, inScope: false })).then((ok) => ok && toast.show(`${client.name} is left out of the ${season.year} season`, { undo: () => { void season.update(client, (d) => ({ ...d, inScope: true })); } }))}>
          <MinusCircle /> Leave out of this season
        </Button>
      </div>
      <RequestWizard season={season} clientIds={[client.id]} open={asking} onOpenChange={setAsking} />
    </div>
  );
}

const viewShort = (views: SeasonRow['views'], key: string) => views.find((v) => v.key === key)?.def.short ?? '';

function NoteField({ label, hint, value, placeholder, onSave }: { label: string; hint?: string; value: string; placeholder: string; onSave: (v: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">
      {label}
      <Textarea rows={3} maxLength={5000} value={draft ?? value} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== null && draft !== value) void onSave(draft).then(() => setDraft(null)); else setDraft(null); }} className="font-normal" />
      {hint && <span className="text-[11.5px] font-normal text-ink-3">{hint}</span>}
    </label>
  );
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
        const live = items.filter((r) => !r.na);
        return (
          <div key={p.key}>
            <div className="mb-1 flex items-center gap-2">
              <span className="text-[12px] font-semibold text-ink-2">{p.label}</span>
              <span className="text-[11px] text-ink-3">{p.hint}</span>
              <Bar done={live.filter((r) => r.done).length} total={live.length} className="ml-auto w-16" />
            </div>
            <ul className="flex flex-col">
              {items.map((r) => (
                <li key={r.id} className="group flex items-center gap-2.5 py-1">
                  <button role="checkbox" aria-checked={r.done} disabled={r.na} aria-label={r.text} onClick={() => void toggle(r, { done: !r.done })}
                    className={cn('flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors disabled:opacity-40', r.done ? 'border-ok bg-ok text-white' : 'border-line-strong hover:border-ok')}>
                    {r.done && <Check className="size-3" strokeWidth={3} />}
                  </button>
                  <span className={cn('min-w-0 flex-1 text-[12.5px]', (r.done || r.na) && 'text-ink-3', r.na && 'line-through')}>{r.text}</span>
                  {r.on && r.done && <span className="num text-[11px] text-ink-3">{formatDate(r.on)}</span>}
                  {r.custom
                    ? <IconButton size="sm" label={`Remove ${r.text}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => void set((d) => ({ ...d, custom: d.custom.filter((c) => c.id !== r.id) }))}><Trash2 /></IconButton>
                    : <button onClick={() => void toggle(r, { na: !r.na, done: false })} className="text-[11px] text-ink-3 opacity-0 group-hover:opacity-100 hover:text-ink focus-visible:opacity-100">{r.na ? 'Applies' : 'N/A'}</button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <div className="flex items-center gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} placeholder="Add your own item" aria-label="Add your own checklist item" className="flex-1" />
        <select value={phase} onChange={(e) => setPhase(e.target.value as PhaseKey)} aria-label="Phase" className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[12.5px]">
          {PHASES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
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
  const [draft, setDraft] = useState<Partial<YearEndData['gf']>>({});
  const field = (k: 'chair' | 'place' | 'dividend', label: string, placeholder: string) => (
    <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">{label}
      <Input value={draft[k] ?? data.gf[k]} placeholder={placeholder} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
        onBlur={() => { if (draft[k] !== undefined && draft[k] !== data.gf[k]) void set({ [k]: draft[k] }); setDraft({}); }} />
    </label>
  );
  const download = () => downloadText(`Protokoll ${client.name} ${season.year}.txt`, text);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {field('chair', 'Chair', 'Navn')}
        {field('place', 'Place', 'Sted')}
        {field('dividend', 'Dividend', 'f.eks. NOK 100 000')}
      </div>
      <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
        <input type="checkbox" className="size-4 accent-[var(--c-accent)]" checked={data.gf.withoutMeeting} onChange={(e) => void set({ withoutMeeting: e.target.checked })} />
        Held without a meeting (decided in writing)
      </label>
      <pre className="max-h-72 overflow-auto rounded-lg border border-line bg-sunken/50 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-ink-2">{text}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void navigator.clipboard.writeText(text).then(onCopy)}><ClipboardCopy /> Copy</Button>
        {!IS_ARTIFACT && <Button size="sm" variant="ghost" onClick={download}><Download /> Download</Button>}
        <span className="text-[11.5px] text-ink-3">A draft: adapt it to the articles of association before it is signed.</span>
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
      <div className="max-w-3xl rounded-xl border border-line bg-surface px-5 py-4">
        <div className="mb-2 flex items-center gap-2">
          <RiskDot level={row.risk.level} />
          <span className="text-[13px] font-semibold">Årsoppgjør {season.year}</span>
          <FormPill form={row.data.profile.form} audited={row.data.profile.audited} />
          <Link to={`/year-end?client=${client.id}`} className="ml-auto text-[12.5px] text-accent hover:underline">See the whole season</Link>
        </div>
        <ClientSeasonBody season={season} row={row} />
      </div>
    );
  }
  const excluded = season.excluded.some((x) => x.client.id === client.id);
  return (
    <div className="max-w-xl rounded-xl border border-line bg-surface px-5 py-5">
      <p className="text-[13.5px] font-semibold">{excluded ? `Left out of the ${season.year} season` : season.started ? `Not in the ${season.year} season` : `The ${season.year} season isn’t set up yet`}</p>
      <p className="mt-1 text-[13px] text-ink-2">
        {season.started
          ? 'Add the client to follow its year-end here: every step with its deadline, the documents to ask for, a checklist and the general meeting.'
          : 'Set up the season once for all your clients, and each client’s year-end shows here.'}
      </p>
      <div className="mt-3">
        {season.started
          ? client.status === 'active' && <Button variant="primary" onClick={() => void add()}><Plus /> Add to the {season.year} season</Button>
          : <Link to="/year-end" className="inline-flex h-8 items-center rounded-lg bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover">Set up the season</Link>}
      </div>
    </div>
  );
}
