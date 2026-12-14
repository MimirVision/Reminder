// "Check Brønnøysund": fetches the public facts for every client in the season that has an organisasjonsnummer (only
// the numbers are sent, and only when the button is pressed), then shows what the register says: accounts filed,
// profiles that differ, clients in bankruptcy or winding up. Nothing in the season changes until you apply it.

import { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, FileCheck2, Repeat } from 'lucide-react';
import { useStore } from '../../data/store';
import { accountsFiled, BrregError, carryDismissed, lookupRegistry, profileDifferences, profileFromRegistry, readRegistry, type RegistryInfo } from '../../lib/brreg';
import { workSuggestions } from '../../lib/registryWork';
import { isOpen, type Client } from '../../lib/types';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/field';
import { Dialog } from '../../ui/overlay';
import { useToast } from '../../ui/toast';
import { Link } from '../../router';
import { WorkSuggestionRow } from '../Registry';
import { StrayList } from './Stray';
import type { Season } from './useSeason';

type Result = { client: Client; info: RegistryInfo | null; error?: string };

/** Runs lookups a few at a time, so a large season doesn't flood the register. */
async function inBatches<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>, onDone: (n: number) => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0, done = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
      onDone(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

export function BrregCheckDialog({ season, open, onOpenChange }: { season: Season; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { run, today, repo, snap, clientById } = useStore();
  const toast = useToast();
  const withOrg = season.rows.filter((r) => r.client.orgNumber);
  const without = season.rows.filter((r) => !r.client.orgNumber);
  const [progress, setProgress] = useState<number | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [apply, setApply] = useState<Set<string>>(new Set());

  const reset = (o: boolean) => { if (!o) { setResults(null); setProgress(null); } onOpenChange(o); };

  const check = async () => {
    setProgress(0);
    const out = await inBatches(withOrg, 4, async (r): Promise<Result> => {
      try { return { client: r.client, info: await lookupRegistry(r.client.orgNumber!, today) }; }
      catch (e) { return { client: r.client, info: null, error: e instanceof BrregError ? e.message : 'The lookup failed.' }; }
    }, setProgress);
    const found = out.filter((x) => x.info);
    if (found.length) await run(async (rp) => { for (const x of found) await rp.updateClient(x.client.id, { registry: carryDismissed(x.info!, x.client.registry) }); });
    setResults(out);
    setApply(new Set(out.filter((x) => x.info && differences(x).length).map((x) => x.client.id)));
    setProgress(null);
  };

  const row = (id: string) => season.rows.find((r) => r.client.id === id);
  const differences = (x: Result) => (x.info && row(x.client.id) ? profileDifferences(row(x.client.id)!.data.profile, x.info) : []);
  const filed = (results ?? []).filter((x) => accountsFiled(x.info, season.year));
  const filedTasks = filed.flatMap((x) => row(x.client.id)?.views.find((v) => v.key === 'filed')?.tasks.filter((t) => isOpen(t.status)) ?? []);
  const changed = (results ?? []).filter((x) => differences(x).length);
  const warnings = (results ?? []).filter((x) => x.info?.bankrupt || x.info?.dissolving);
  const failed = (results ?? []).filter((x) => x.error);
  const checkedRows = season.rows.filter((r) => (results ?? []).some((x) => x.info && x.client.id === r.client.id));
  // From the client as it is now: the facts just saved, with what was dismissed since.
  const work = (results ?? []).flatMap((x) => {
    const client = clientById.get(x.client.id);
    if (!x.info || !client || client.status === 'archived') return [];
    return workSuggestions(readRegistry(client.registry), snap.schedules.filter((s) => s.clientId === client.id)).map((suggestion) => ({ client, suggestion }));
  });

  const applyProfiles = async () => {
    const picked = changed.filter((x) => apply.has(x.client.id));
    const ok = await season.updateMany(picked.map((x) => x.client), (d, c) => {
      const info = picked.find((x) => x.client.id === c.id)!.info!;
      return { ...d, profile: profileFromRegistry(d.profile, info), gf: { ...d.gf, chair: d.gf.chair || info.chair || '' } };
    });
    if (ok) { toast.show(`Updated ${picked.length} profile${picked.length === 1 ? '' : 's'} from Enhetsregisteret`); setApply(new Set()); }
  };
  const closeTasks = () => run(async (rp) => { for (const t of filedTasks) await rp.updateOccurrence(t.id, { status: 'done' }); },
    { success: `Marked ${filedTasks.length} filing task${filedTasks.length === 1 ? '' : 's'} done` });

  return (
    <Dialog open={open} onOpenChange={reset} title="Check Brønnøysundregistrene" width="max-w-xl"
      description="Fetches each client’s public facts from Enhetsregisteret: company form, VAT, employees, auditor and the last filed annual accounts. Only the organisasjonsnummer is sent."
      footer={results ? <Button onClick={() => reset(false)}>Done</Button> : <>
        <Button onClick={() => reset(false)}>Cancel</Button>
        <Button variant="primary" loading={progress !== null} disabled={!withOrg.length || !repo.registry} onClick={() => void check()}>
          <Building2 /> {progress !== null ? `Checking ${progress} of ${withOrg.length}` : `Check ${withOrg.length} client${withOrg.length === 1 ? '' : 's'}`}
        </Button>
      </>}>
      {!repo.registry ? (
        <p className="text-[13px] text-ink-2">Organisasjonsnummer needs the database update: run <span className="num">ledger.sql</span> again in Supabase, then reload.</p>
      ) : !results ? (
        <div className="flex flex-col gap-3 text-[13px] text-ink-2">
          <p><span className="num font-semibold text-ink">{withOrg.length}</span> of {season.rows.length} clients in the season have an organisasjonsnummer.</p>
          {without.length > 0 && (
            <div className="rounded-lg bg-sunken px-3 py-2.5 text-[12.5px]">
              <p className="font-medium text-ink">Without a number ({without.length})</p>
              <p className="mt-0.5 text-ink-3">Add it under Edit details on the client’s page: {without.slice(0, 8).map((r, i) => (
                <span key={r.client.id}>{i > 0 && ', '}<Link to={`/clients/${r.client.id}`} className="text-accent hover:underline">{r.client.name}</Link></span>
              ))}{without.length > 8 && ` and ${without.length - 8} more`}.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 text-[13px]">
          <Section icon={FileCheck2} tone="text-ok" title={`Accounts for ${season.year} filed: ${filed.length}`}>
            {filed.length ? <>
              <p className="text-ink-2">{filed.map((x) => x.client.name).join(', ')}. The “til Regnskapsregisteret” step is now done for them.</p>
              {filedTasks.length > 0 && <Button size="sm" className="mt-2 self-start" onClick={() => void closeTasks()}><CheckCircle2 /> Mark {filedTasks.length} open filing task{filedTasks.length === 1 ? '' : 's'} done</Button>}
            </> : <p className="text-ink-3">None yet. The register shows accounts once Regnskapsregisteret has received them.</p>}
          </Section>
          <Section icon={Building2} title={`Profiles that differ: ${changed.length}`}>
            {changed.length ? <>
              <div className="flex flex-col gap-2">
                {changed.map((x) => (
                  <Checkbox key={x.client.id} checked={apply.has(x.client.id)} label={x.client.name} description={differences(x).join(' · ')}
                    onChange={(v) => setApply((s) => { const n = new Set(s); if (v) n.add(x.client.id); else n.delete(x.client.id); return n; })} />
                ))}
              </div>
              <Button size="sm" className="mt-2 self-start" disabled={!apply.size} onClick={() => void applyProfiles()}>Use the register’s facts for {apply.size}</Button>
            </> : <p className="text-ink-3">Every profile matches the register.</p>}
          </Section>
          <StrayList season={season} rows={checkedRows} showClient />
          {work.length > 0 && (
            <Section icon={Repeat} tone="text-info" title={`Recurring work that doesn’t match: ${work.length}`}>
              <p className="mb-2 text-[12.5px] text-ink-3">From VAT registration and employees in the register. Nothing changes until you press a button.</p>
              <ul className="flex flex-col gap-2">{work.map((w) => <WorkSuggestionRow key={`${w.client.id}:${w.suggestion.kind}`} client={w.client} suggestion={w.suggestion} showClient />)}</ul>
            </Section>
          )}
          {warnings.length > 0 && (
            <Section icon={AlertTriangle} tone="text-danger" title="Needs attention">
              <ul className="flex flex-col gap-0.5 text-ink-2">
                {warnings.map((x) => <li key={x.client.id}><span className="font-medium text-ink">{x.client.name}</span>: {x.info!.bankrupt ? 'konkurs' : 'under avvikling'}</li>)}
              </ul>
            </Section>
          )}
          {failed.length > 0 && (
            <Section icon={AlertTriangle} tone="text-warn" title={`Couldn’t check ${failed.length}`}>
              <ul className="flex flex-col gap-0.5 text-ink-2">{failed.map((x) => <li key={x.client.id}><span className="font-medium text-ink">{x.client.name}</span>: {x.error}</li>)}</ul>
            </Section>
          )}
        </div>
      )}
    </Dialog>
  );
}

function Section({ icon: Icon, tone = 'text-ink-3', title, children }: { icon: typeof Building2; tone?: string; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col">
      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold"><Icon className={`size-4 ${tone}`} />{title}</h3>
      {children}
    </section>
  );
}

