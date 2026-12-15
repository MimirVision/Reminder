// Starting a season: Ledger lists the active clients with a guess at each one's profile (last season's when there was
// one), you tick who is in and correct what it got wrong, and the season starts with a plan for every client.
import { readRegistry } from '../../lib/brreg';
import { useMemo, useState } from 'react';
import { ArrowRight, Building2, CalendarClock, History, Sparkles } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays } from '../../lib/dates';
import type { Client } from '../../lib/types';
import { defaultHours, dueFor, FORMS, MILESTONES, newYearEnd, PROFILE_FLAGS, type CompanyForm, type YearEndProfile } from '../../lib/yearEnd';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { dayMonth, daysText } from './bits';
import type { Season } from './useSeason';

interface Draft { in: boolean; profile: YearEndProfile; hours: number; fromLastYear: boolean; note: string }

export function StartSeason({ season }: { season: Season }) {
  const { snap, today } = useStore();
  const { year } = season;
  const candidates = useMemo(() => snap.clients.filter((c) => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name)), [snap.clients]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(candidates.map((c) => {
    const prev = season.read(c, year - 1);
    const profile = prev?.profile ?? season.guess(c);
    return [c.id, { in: prev ? prev.inScope : true, profile, hours: prev?.estHours ?? defaultHours(profile), fromLastYear: !!prev, note: prev?.nextYear ?? '' }];
  })));
  const [busy, setBusy] = useState(false);
  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const setProfile = (id: string, patch: Partial<YearEndProfile>) => setDrafts((d) => {
    const profile = { ...d[id].profile, ...patch };
    // The hours follow the profile until you change them yourself.
    const hours = d[id].hours === defaultHours(d[id].profile) ? defaultHours(profile) : d[id].hours;
    return { ...d, [id]: { ...d[id], profile, hours } };
  });
  const chosen = candidates.filter((c) => drafts[c.id]?.in);
  const hours = chosen.reduce((s, c) => s + drafts[c.id].hours, 0);
  const carried = candidates.filter((c) => drafts[c.id]?.fromLastYear).length;
  const registered = candidates.filter((c) => !drafts[c.id]?.fromLastYear && readRegistry(c.registry)).length;

  const start = async () => {
    setBusy(true);
    try {
      await season.updateMany(candidates, (_d, c: Client) => {
        const d = drafts[c.id];
        return { ...newYearEnd(d.profile, season.read(c, year - 1), readRegistry(c.registry)?.chair, year), profile: d.profile, estHours: d.hours, inScope: d.in };
      });
    } finally { setBusy(false); }
  };

  // The season's statutory dates, as a preview of what's ahead.
  const AS: YearEndProfile = { form: 'AS', audited: false, employees: true, vat: true, inventory: false, projects: false, car: false };
  const dates = MILESTONES.filter((m) => m.kind === 'deadline').map((m) => ({ m, due: dueFor(m, year, AS) }));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="overflow-clip rounded-2xl border border-line bg-surface">
        <div className="relative overflow-hidden border-b border-line px-6 py-6">
          <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-accent/10 blur-3xl" aria-hidden />
          <div className="relative flex items-start gap-4">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink"><Sparkles className="size-5" /></div>
            <div className="min-w-0">
              <h2 className="text-[19px] font-semibold tracking-[-0.015em]">Set up årsoppgjøret for {year}</h2>
              <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-2">
                Ledger has guessed each client’s company form and what applies from its name, tasks and notes
                {registered ? <>, used Enhetsregisteret’s facts for <span className="font-medium text-ink">{registered}</span></> : ''}
                {carried ? <>, and brought over last season’s profile for <span className="font-medium text-ink">{carried}</span> of them</> : ''}.
                Check the list, untick anyone you don’t do the year-end for, and start. Everything can be changed later.
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] font-medium text-ink-3">
                <th className="w-10 py-2 pl-5"><span className="sr-only">In the season</span></th>
                <th className="py-2 pr-3 font-medium">Client</th>
                <th className="w-28 py-2 pr-3 font-medium">Form</th>
                {PROFILE_FLAGS.map((f) => <th key={f.key} className="w-[74px] py-2 text-center font-medium" title={f.hint}>{f.label}</th>)}
                <th className="w-20 py-2 pr-5 text-right font-medium" title="A rough estimate, for planning the season">Hours</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const d = drafts[c.id];
                return (
                  <tr key={c.id} className={cn('border-b border-line/70 last:border-0', !d.in && 'text-ink-3')}>
                    <td className="py-2 pl-5"><input type="checkbox" className="size-4 accent-[var(--c-accent)]" checked={d.in} onChange={(e) => set(c.id, { in: e.target.checked })} aria-label={`Include ${c.name}`} /></td>
                    <td className="py-2 pr-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn('truncate font-medium', d.in ? 'text-ink' : 'text-ink-3')}>{c.name}</span>
                        {d.fromLastYear ? <span title="Profile from last season"><History className="size-3.5 shrink-0 text-ink-3" /></span>
                          : readRegistry(c.registry) && <span title="Form, auditor, employees and VAT from Enhetsregisteret"><Building2 className="size-3.5 shrink-0 text-ink-3" /></span>}
                      </div>
                      {d.note && d.in && <p className="mt-0.5 line-clamp-1 text-[11.5px] text-warn" title={d.note}>Husk: {d.note}</p>}
                    </td>
                    <td className="py-2 pr-3">
                      <select value={d.profile.form} disabled={!d.in} aria-label={`Company form for ${c.name}`} onChange={(e) => setProfile(c.id, { form: e.target.value as CompanyForm })}
                        className="h-7 w-full rounded-md border border-line-strong bg-surface px-1.5 text-[12.5px] disabled:opacity-50">
                        {FORMS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                      </select>
                    </td>
                    {PROFILE_FLAGS.map((f) => (
                      <td key={f.key} className="py-2 text-center">
                        <input type="checkbox" className="size-4 accent-[var(--c-accent)] disabled:opacity-40" disabled={!d.in} checked={d.profile[f.key]}
                          onChange={(e) => setProfile(c.id, { [f.key]: e.target.checked })} aria-label={`${f.label}: ${c.name}`} />
                      </td>
                    ))}
                    <td className="py-2 pr-5 text-right">
                      <input type="number" min={0} max={500} step={0.5} value={d.hours} disabled={!d.in} aria-label={`Hours for ${c.name}`}
                        onChange={(e) => set(c.id, { hours: Math.max(0, Math.min(500, Number(e.target.value) || 0)) })}
                        className="num h-7 w-16 rounded-md border border-line-strong bg-surface px-1.5 text-right text-[12.5px] disabled:opacity-50" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-sunken/50 px-5 py-3.5">
          <p className="text-[12.5px] text-ink-2"><span className="num font-semibold text-ink">{chosen.length}</span> clients · about <span className="num font-semibold text-ink">{hours}</span> hours of year-end work</p>
          <Button variant="primary" className="ml-auto" loading={busy} disabled={!chosen.length} onClick={() => void start()}>
            Start the {year} season <ArrowRight />
          </Button>
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold"><CalendarClock className="size-4 text-ink-3" /> The {year} deadlines</h3>
          <ol className="mt-3 flex flex-col gap-2.5">
            {dates.map(({ m, due }) => (
              <li key={m.key} lang="nb" className="flex items-baseline gap-3">
                <span className="num w-16 shrink-0 text-[12px] font-medium text-ink">{dayMonth(due.date)}</span>
                <span className="min-w-0 flex-1 text-[12.5px] leading-snug break-words hyphens-auto text-ink-2">
                  {m.label(AS).replace(' levert', '').replace(' og sammenstillingsoppgaver sendt', ' og sammenstillingsoppgaver')}
                  {due.moved && <span className="block text-[11px] text-ink-3">Moved from a weekend</span>}
                </span>
                <span className="num shrink-0 text-[11px] text-ink-3">{daysText(diffDays(due.date, today))}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-[11.5px] leading-relaxed text-ink-3">The usual dates, moved past weekends and public holidays where the authorities move them. Check Skatteetaten and Brønnøysundregistrene for any change, and for clients with their own deadlines.</p>
        </section>
      </aside>
    </div>
  );
}
