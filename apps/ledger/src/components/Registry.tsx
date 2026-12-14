// Enhetsregisteret in the app: the lookup (only when the user presses the button, sending only the number) and the
// facts shown on a client.

import { useState } from 'react';
import { AlertTriangle, Building2, ExternalLink, Repeat, RefreshCw } from 'lucide-react';
import { useStore } from '../data/store';
import { BrregError, carryDismissed, formatOrgNumber, lookupRegistry, prettyCompanyName, readRegistry, registryPage, type RegistryInfo } from '../lib/brreg';
import { formatDate } from '../lib/format';
import { dismiss as dismissed, suggestedSchedule, workSuggestions, type WorkSuggestion } from '../lib/registryWork';
import type { Client } from '../lib/types';
import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { useToast } from '../ui/toast';
import { fromLines } from './Checklist';

/** A lookup with its own busy and error state. */
export function useRegistryLookup() {
  const { today } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lookup = async (org: string): Promise<RegistryInfo | null> => {
    setBusy(true); setError(null);
    try {
      return await lookupRegistry(org, today);
    } catch (e) {
      setError(e instanceof BrregError ? e.message : 'The lookup failed. Try again.');
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, lookup };
}

/** The facts in short phrases: "Aksjeselskap", "MVA", "4 ansatte"… */
export function registryFacts(info: RegistryInfo): { label: string; tone?: 'danger' | 'warn' }[] {
  return [
    ...(info.bankrupt ? [{ label: 'Konkurs', tone: 'danger' as const }] : []),
    ...(info.dissolving ? [{ label: 'Under avvikling', tone: 'warn' as const }] : []),
    ...(info.formLabel ? [{ label: info.formLabel }] : []),
    { label: info.vat ? 'MVA-registrert' : 'Ikke MVA-registrert' },
    ...(info.employees != null ? [{ label: `${info.employees} ansatt${info.employees === 1 ? '' : 'e'}` }] : []),
    { label: info.auditor ? `Revisor: ${prettyCompanyName(info.auditor)}` : 'Ingen revisor' },
    { label: info.lastAccounts ? `Siste årsregnskap: ${info.lastAccounts}` : 'Ingen innsendte årsregnskap' },
  ];
}

/** The register's facts as a small card: used in the client dialog after a lookup. */
export function RegistryPreview({ info, className }: { info: RegistryInfo; className?: string }) {
  const roles = [
    info.manager && ['Daglig leder', info.manager], info.chair && ['Styreleder', info.chair], info.accountant && ['Regnskapsfører', prettyCompanyName(info.accountant)],
  ].filter(Boolean) as [string, string][];
  return (
    <div className={cn('rounded-lg border border-line bg-sunken px-3 py-2.5 text-[12.5px]', className)} aria-live="polite">
      <p className="font-medium text-ink">{prettyCompanyName(info.name)}</p>
      <p className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-ink-2">
        {registryFacts(info).map((f, i) => (
          <span key={i} className={cn(f.tone === 'danger' && 'font-medium text-danger', f.tone === 'warn' && 'font-medium text-warn')}>
            {i > 0 && <span aria-hidden className="mr-2 text-ink-3">·</span>}{f.label}
          </span>
        ))}
      </p>
      {info.industry && <p className="mt-0.5 text-ink-3">{info.industry}</p>}
      {roles.length > 0 && (
        <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
          {roles.map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="truncate text-ink-2">{v}</dd></div>)}
        </dl>
      )}
    </div>
  );
}

/** One line under a client's name: org number and the register's facts, with a refresh button. */
export function ClientRegistryLine({ client }: { client: Client }) {
  const { run, repo } = useStore();
  const { busy, error, lookup } = useRegistryLookup();
  const info = readRegistry(client.registry);
  if (!repo.registry || !client.orgNumber) return null;
  const refresh = async () => {
    const next = await lookup(client.orgNumber!);
    if (next) await run((r) => r.updateClient(client.id, { registry: carryDismissed(next, client.registry) }), { success: 'Updated from Enhetsregisteret' });
  };
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
      <span className="inline-flex items-center gap-1.5">
        <Building2 className="size-3.5 text-ink-3" />
        <span className="num">{formatOrgNumber(client.orgNumber)}</span>
      </span>
      {info && registryFacts(info).map((f, i) => (
        <span key={i} className={cn('inline-flex items-center gap-1', f.tone === 'danger' && 'font-medium text-danger', f.tone === 'warn' && 'font-medium text-warn')}>
          <span aria-hidden className="text-ink-3">·</span>
          {f.tone && <AlertTriangle className="size-3.5" />}{f.label}
        </span>
      ))}
      <span aria-hidden className="text-ink-3">·</span>
      <button onClick={refresh} disabled={busy} className="inline-flex items-center gap-1 text-ink-3 hover:text-ink disabled:opacity-50"
        title={info ? `Fetched ${formatDate(info.fetchedOn)}. Sends only the organisasjonsnummer.` : 'Sends only the organisasjonsnummer.'}>
        <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />{info ? 'Refresh' : 'Fetch from Brreg'}
      </button>
      <a href={registryPage(client.orgNumber)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink-3 hover:text-ink">
        <ExternalLink className="size-3.5" /><span className="sr-only">Open in </span>Brønnøysund
      </a>
      {error && <span role="alert" className="w-full text-danger">{error}</span>}
    </div>
  );
}

/** The fixes for register suggestions: add the schedule, end the VAT schedules, or hide the suggestion. */
export function useWorkFix() {
  const { run, today, snap } = useStore();
  const toast = useToast();
  const apply = async (client: Client, s: WorkSuggestion) => {
    if (s.kind === 'end-vat') {
      await run(async (r) => { for (const x of s.schedules) await r.endSchedule(x.id, today, false); },
        { success: `Ended ${s.schedules.length === 1 ? `“${s.schedules[0].title}”` : `${s.schedules.length} VAT schedules`} for ${client.name}. Tasks already created stay.` });
      return;
    }
    const templates = snap.workspace.settings.checklistTemplates;
    const schedule = suggestedSchedule(s.kind, client.id, today, fromLines(s.kind === 'add-vat' ? templates?.vat : templates?.payroll));
    await run((r) => r.createSchedule(schedule), { generate: true, success: `Added ${schedule.title} for ${client.name}` });
  };
  // Kept with the client's register facts, so it lasts across refreshes and is gone with the facts.
  const dismiss = async (client: Client, s: WorkSuggestion) => {
    const info = readRegistry(client.registry);
    if (!info) return;
    const before = client.registry;
    if (await run((r) => r.updateClient(client.id, { registry: dismissed(info, s.kind) }).then(() => true))) {
      toast.show('Suggestion hidden for this client', { undo: () => void run((r) => r.updateClient(client.id, { registry: before })) });
    }
  };
  return { apply, dismiss };
}

/** One suggestion: what doesn't match and its fix. */
export function WorkSuggestionRow({ client, suggestion: s, showClient }: { client: Client; suggestion: WorkSuggestion; showClient?: boolean }) {
  const { apply, dismiss } = useWorkFix();
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await apply(client, s); } finally { setBusy(false); } };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="min-w-0 flex-[1_1_16rem] text-[12.5px] text-ink-2">
        {showClient && <span className="font-medium text-ink">{client.name}: </span>}{s.text}
      </span>
      <span className="flex items-center gap-1.5">
        <Button size="sm" loading={busy} onClick={() => void go()}>{s.action}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void dismiss(client, s)}>Not needed</Button>
      </span>
    </li>
  );
}

/** On a client's page: where Enhetsregisteret and the client's recurring work disagree. Suggestions only. */
export function RegistryWork({ client }: { client: Client }) {
  const { snap, repo } = useStore();
  const info = readRegistry(client.registry);
  if (!repo.registry || client.status === 'archived' || !info) return null;
  const items = workSuggestions(info, snap.schedules.filter((s) => s.clientId === client.id));
  if (!items.length) return null;
  return (
    <section aria-label="Register and recurring work" className="mb-5 rounded-xl border border-info/30 bg-info-soft/60 px-4 py-3">
      <h2 className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold">
        <Repeat className="size-4 shrink-0 text-info" />Enhetsregisteret and the recurring work don’t match
        <span className="text-[12px] font-normal whitespace-nowrap text-ink-3">Fetched {formatDate(info.fetchedOn)}</span>
      </h2>
      <ul className="flex flex-col gap-2">{items.map((s) => <WorkSuggestionRow key={s.kind} client={client} suggestion={s} />)}</ul>
    </section>
  );
}
