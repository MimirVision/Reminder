// The season's documents: what each client has been asked for, what has arrived, and who to remind. Asking is one
// email per client, written from its profile (bank, loans, open items, stock count, OTP…), sent from your own
// email program one client after the other.
import { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, FileCheck2, FileText, Mail, SkipForward } from 'lucide-react';
import { useStore } from '../../data/store';
import { addDays, diffDays, maxDate, type ISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import type { Lang } from '../../lib/documentRequest';
import type { Client, ClientDocument } from '../../lib/types';
import { yearEndDocuments, type YearEndData } from '../../lib/yearEnd';
import { yearEndRequestEmail } from '../../lib/yearEndTexts';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Input, Segmented, Textarea } from '../../ui/field';
import { Dialog } from '../../ui/overlay';
import { EmptyState } from '../../ui/states';
import { useToast } from '../../ui/toast';
import { newItemId } from '../Checklist';
import { Bar, FormPill } from './bits';
import type { Season, SeasonRow } from './useSeason';

/** The client's documents for this season, and the list its profile asks for that it doesn't have yet. */
export function seasonDocs(client: Client, data: YearEndData, year: number) {
  const docs = (client.documents ?? []).filter((d) => data.docIds.includes(d.id));
  const have = new Set((client.documents ?? []).map((d) => d.text.trim().toLowerCase()));
  const missing = yearEndDocuments(data.profile, year).filter((t) => !have.has(t.toLowerCase()));
  return { docs, missing };
}

/** Adds the profile's list to the client's documents (and to the season), without asking for anything yet. */
export function useAddYearEndList(season: Season) {
  const { run } = useStore();
  return async (client: Client) => {
    const data = season.current(client);
    const { missing } = seasonDocs(client, data, season.year);
    const existing = (client.documents ?? []).filter((d) => yearEndDocuments(data.profile, season.year).some((t) => t.toLowerCase() === d.text.trim().toLowerCase()));
    const added: ClientDocument[] = missing.map((text) => ({ id: newItemId(), text, received: false, requestedOn: null, receivedOn: null }));
    if ((client.documents ?? []).length + added.length > 100) return false;
    if (added.length) {
      const ok = await run(async (r) => { await r.updateClient(client.id, { documents: [...(client.documents ?? []), ...added] }); return true; }, { success: `Added ${added.length} documents for ${client.name}` });
      if (!ok) return false;
    }
    return season.update(client, (d) => ({ ...d, docIds: [...new Set([...d.docIds, ...existing.map((x) => x.id), ...added.map((x) => x.id)])] }));
  };
}

export function DocumentsView({ season, onRequest, onOpen }: { season: Season; onRequest: (ids: string[]) => void; onOpen: (r: SeasonRow) => void }) {
  const { today } = useStore();
  const addList = useAddYearEndList(season);
  const { rows } = season;
  const notAsked = rows.filter((r) => r.docs.requested === 0 && r.views.some((v) => v.key === 'docs' && (v.state === 'todo' || v.state === 'doing')));
  const toRemind = rows.filter((r) => r.docs.waitingDays !== null && r.docs.waitingDays >= 7 && r.docs.received < r.docs.total);
  const all = rows.reduce((a, r) => ({ total: a.total + r.docs.total, received: a.received + r.docs.received }), { total: 0, received: 0 });

  if (!rows.length) return <EmptyState icon={FileText} title="No clients in the season" />;
  return (
    <section className="overflow-clip rounded-2xl border border-line bg-surface" aria-label="Documents">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-[200px] flex-1">
          {all.total ? <>
            <p className="text-[12.5px] text-ink-2"><span className="num font-semibold text-ink">{all.received}</span> of <span className="num">{all.total}</span> documents received</p>
            <Bar done={all.received} total={all.total} className="mt-1.5 max-w-xs" />
          </> : <p className="text-[12.5px] text-ink-2">No document lists yet. <span className="text-ink-3">Asking makes each client’s list from its profile (payroll, VAT, stock, car…) and writes the email for you.</span></p>}
        </div>
        {toRemind.length > 0 && <Button size="sm" onClick={() => onRequest(toRemind.map((r) => r.client.id))}><Mail /> Remind {toRemind.length}</Button>}
        {notAsked.length > 0 && <Button size="sm" variant="primary" onClick={() => onRequest(notAsked.map((r) => r.client.id))}><Mail /> Ask {notAsked.length} client{notAsked.length === 1 ? '' : 's'}</Button>}
      </div>
      <ul className="divide-y divide-line/70">
        {rows.map((r) => {
          const { docs, missing } = seasonDocs(r.client, r.data, season.year);
          const open = docs.filter((d) => !d.received);
          const asked = docs.filter((d) => d.requestedOn).map((d) => d.requestedOn!).sort()[0] ?? null;
          const allIn = docs.length > 0 && !open.length;
          const lastIn = allIn ? docs.map((d) => d.receivedOn ?? '').sort().at(-1) : null;
          return (
            <li key={r.client.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5">
              <button onClick={() => onOpen(r)} className="flex min-w-[220px] flex-1 items-center gap-2 text-left">
                <span className="truncate text-[13px] font-medium hover:text-accent">{r.client.name}</span>
                <FormPill form={r.data.profile.form} audited={r.data.profile.audited} />
              </button>
              <span className="flex w-36 items-center gap-2">
                <Bar done={docs.filter((d) => d.received).length} total={docs.length} className="flex-1" />
                <span className="num w-10 text-right text-[11.5px] text-ink-3">{docs.filter((d) => d.received).length}/{docs.length}</span>
              </span>
              <span className={cn('w-48 text-[12px]', allIn ? 'text-ok' : asked && diffDays(today, asked) >= 10 ? 'text-warn' : 'text-ink-3')}>
                {allIn ? <span className="inline-flex items-center gap-1"><FileCheck2 className="size-3.5" /> All in{lastIn ? ` ${formatDate(lastIn)}` : ''}</span>
                  : asked ? `Asked ${formatDate(asked)} · ${diffDays(today, asked)} days` : docs.length ? 'Not asked yet' : 'No list yet'}
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                {!docs.length && missing.length > 0 && <Button size="sm" variant="ghost" onClick={() => void addList(r.client)}>Add list</Button>}
                {!allIn && <Button size="sm" onClick={() => onRequest([r.client.id])}><Mail /> {asked ? 'Remind' : 'Ask'}</Button>}
              </span>
              {open.length > 0 && (
                <p className="w-full truncate pl-0.5 text-[11.5px] text-ink-3">Waiting for: {open.map((d) => d.text.replace(/ per 31\.12\.\d{4}/, '')).join(' · ')}</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Asks one client after another: each email written from its profile, opened in your email program, then recorded. */
export function RequestWizard({ season, clientIds, open, onOpenChange }: { season: Season; clientIds: string[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={clientIds.length === 1 ? 'Ask for the year-end documents' : `Ask ${clientIds.length} clients for their year-end documents`} width="max-w-2xl"
      description="Ledger writes each email from the client’s profile; your own email program sends it. Nothing is sent from Ledger.">
      {open && <Wizard season={season} clientIds={clientIds} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function Wizard({ season, clientIds, onDone }: { season: Season; clientIds: string[]; onDone: () => void }) {
  const { snap, today, run, clientById, saveSettings } = useStore();
  const toast = useToast();
  const [i, setI] = useState(0);
  const [asked, setAsked] = useState(0);
  const [lang, setLang] = useState<Lang>((snap.workspace.settings.documentRequestLang as Lang) ?? 'nb');
  const [by, setBy] = useState<ISODate>(() => maxDate(addDays(today, 14), `${season.year + 1}-01-20`));
  const clients = useMemo(() => clientIds.map((id) => clientById.get(id)).filter((c): c is Client => !!c), [clientIds, clientById]);
  const client = clients[i];
  const data = client ? season.current(client) : null;
  const plan = useMemo(() => {
    if (!client || !data) return null;
    const { docs, missing } = seasonDocs(client, data, season.year);
    const outstanding = docs.filter((d) => !d.received);
    // A client asked before gets a reminder for what's still missing; otherwise the whole list.
    return outstanding.length ? { existing: outstanding, add: [] as string[] } : { existing: [] as ClientDocument[], add: docs.length ? [] : missing };
  }, [client, data, season.year]);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [to, setTo] = useState('');
  const [edited, setEdited] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = client?.id ?? '';
  const [forKey, setForKey] = useState('');
  if (key !== forKey) { setForKey(key); setSkip(new Set()); setTo(client?.contactEmail ?? ''); setEdited(null); }

  if (!client || !plan || !data) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-ok-soft text-ok"><Check className="size-5" /></span>
        <p className="text-[14px] font-semibold">{asked ? `Asked ${asked} client${asked === 1 ? '' : 's'}` : 'Nothing was sent'}</p>
        <p className="max-w-sm text-[12.5px] text-ink-3">The Årsoppgjør page shows what has arrived, and reminds you of anyone still waiting after ten days.</p>
        <Button onClick={onDone}>Close</Button>
      </div>
    );
  }

  const items = [...plan.existing.map((d) => ({ id: d.id, text: d.text })), ...plan.add.map((t) => ({ id: `new:${t}`, text: t }))];
  const chosen = items.filter((x) => !skip.has(x.id));
  const again = plan.existing.some((d) => d.requestedOn && d.requestedOn < today);
  const sender = snap.workspace.settings.displayName?.trim() || '';
  const draft = yearEndRequestEmail({ lang, client, year: season.year, docs: chosen.map((d) => d.text), by, sender, again });
  const mail = edited ?? draft;
  const next = () => (i + 1 < clients.length ? setI(i + 1) : setI(clients.length));

  const record = async () => {
    const ids = new Set(chosen.map((x) => x.id));
    const added: ClientDocument[] = plan.add.filter((t) => ids.has(`new:${t}`)).map((text) => ({ id: newItemId(), text, received: false, requestedOn: today, receivedOn: null }));
    const documents = [...(client.documents ?? []).map((d) => (ids.has(d.id) ? { ...d, requestedOn: today } : d)), ...added];
    if (documents.length > 100) { toast.show('A client holds up to 100 documents. Remove some on the client page first.', { tone: 'error' }); return false; }
    const ok = await run(async (r) => { await r.updateClient(client.id, { documents }); return true; }, { quiet: false });
    if (!ok) return false;
    await season.update(client, (d) => ({
      ...d, docIds: [...new Set([...d.docIds, ...plan.existing.map((x) => x.id), ...added.map((x) => x.id)])], docsRequestedOn: today,
      checklist: { ...d.checklist, 'plan-docs': { done: true, on: today } },
    }));
    return true;
  };
  const send = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const a = document.createElement('a');
    a.href = `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
    a.click();
    const ok = await record();
    setBusy(false);
    if (!ok) return;
    setAsked((n) => n + 1);
    if (lang !== snap.workspace.settings.documentRequestLang) void saveSettings({ documentRequestLang: lang });
    next();
  };
  const copy = () => navigator.clipboard.writeText(`${mail.subject}\n\n${mail.body}`).then(
    () => toast.show('Copied. Paste it into an email.'), () => toast.show('Your browser didn’t allow copying.', { tone: 'error' }));

  return (
    <div className="flex flex-col gap-4">
      {clients.length > 1 && (
        <div className="flex items-center gap-3">
          <Bar done={i} total={clients.length} tone="accent" className="flex-1" />
          <span className="num text-[12px] text-ink-3">{i + 1} of {clients.length}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-semibold">{client.name}</h3>
        <FormPill form={data.profile.form} audited={data.profile.audited} />
        {again && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">Reminder</span>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-3">
          <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto rounded-lg border border-line p-1.5">
            {items.length ? items.map((x) => (
              <li key={x.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-[12.5px] hover:bg-hover">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--c-accent)]" checked={!skip.has(x.id)}
                    onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(x.id); else n.add(x.id); return n; })} />
                  <span className={cn(skip.has(x.id) && 'text-ink-3 line-through')}>{x.text}</span>
                </label>
              </li>
            )) : <li className="px-2 py-3 text-[12.5px] text-ink-3">Everything for this season has arrived.</li>}
          </ul>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">To
            <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.no" />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">Would like them by
              <Input type="date" value={by} min={today} onChange={(e) => e.target.value && setBy(e.target.value)} className="num w-40" />
            </label>
            <Segmented label="Language" value={lang} onChange={(v) => { setLang(v); setEdited(null); }} options={[{ value: 'nb', label: 'Norsk' }, { value: 'en', label: 'English' }]} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Input aria-label="Subject" value={mail.subject} onChange={(e) => setEdited({ ...mail, subject: e.target.value })} className="font-medium" />
          <Textarea aria-label="Email" rows={12} value={mail.body} onChange={(e) => setEdited({ ...mail, body: e.target.value })} className="text-[12.5px]" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <Button variant="ghost" onClick={copy}><Copy /> Copy</Button>
        {clients.length > 1 && <Button variant="ghost" onClick={next}><SkipForward /> Skip</Button>}
        <Button variant="primary" className="ml-auto" loading={busy} disabled={!chosen.length} onClick={() => void send()}>
          <Mail /> Open email{clients.length > 1 && i + 1 < clients.length ? <> &amp; next <ArrowRight /></> : ''}
        </Button>
      </div>
    </div>
  );
}
