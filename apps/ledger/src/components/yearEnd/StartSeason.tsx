// Starting a season: Ledger lists the active clients with a guess at each one's profile (last season's when there was
// one), you tick who is in and correct what it got wrong, and the season starts with a plan for every client.
import { readRegistry } from '../../lib/brreg';
import { useMemo, useState } from 'react';
import { ArrowRight, Building2, History } from 'lucide-react';
import { useStore } from '../../data/store';
import { diffDays } from '../../lib/dates';
import type { Client } from '../../lib/types';
import { defaultHours, dueFor, FORMS, MILESTONES, newYearEnd, PROFILE_FLAGS, type CompanyForm, type YearEndProfile } from '../../lib/yearEnd';
import { ClientAvatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { cn } from '../../ui/cn';
import { Select } from '../../ui/field';
import { dayMonth, daysText } from './bits';
import type { Season } from './useSeason';
import { byName } from '../../lib/names';

const sentence = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

interface Draft { in: boolean; profile: YearEndProfile; hours: number; fromLastYear: boolean; note: string }

export function StartSeason({ season }: { season: Season }) {
  const { snap, today } = useStore();
  const { year } = season;
  const candidates = useMemo(() => snap.clients.filter((c) => c.status === 'active').sort(byName), [snap.clients]);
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
    <div className="flex flex-col gap-4 animate-rise-in">
      <Card as="section">
        <div className="px-5 pt-5 pb-5 md:px-6">
          <h2 className="text-heading font-semibold tracking-[-0.015em] text-balance">Set up årsoppgjøret for {year}</h2>
          <p className="mt-1.5 max-w-[92ch] text-body leading-relaxed text-pretty text-ink-2">
            Ledger has guessed each client’s company form and what applies from its name, tasks and notes
            {registered ? <>, used Enhetsregisteret’s facts for <span className="num font-medium text-ink">{registered}</span></> : ''}
            {carried ? <>, and brought over last season’s profile for <span className="num font-medium text-ink">{carried}</span> of them</> : ''}.
            Check the list, untick anyone you don’t do the year-end for, and start. Everything can be changed later.
          </p>
        </div>
        <ol aria-label={`The ${year} deadlines`} className="grid grid-cols-1 gap-px border-t border-line bg-line md:grid-cols-5">
          {dates.map(({ m, due }) => (
            <li key={m.key} className="flex items-baseline gap-3 bg-surface px-5 py-2.5 md:flex-col md:gap-0 md:py-4 md:first:pl-6">
              <span className="num w-14 shrink-0 text-body font-semibold md:w-auto md:text-title">{dayMonth(due.date)}</span>
              <span className="min-w-0 flex-1 text-small leading-snug text-ink-2 md:mt-1" lang="nb">
                {m.label(AS).replace(' levert', '').replace(' og sammenstillingsoppgaver sendt', ' og sammenstillingsoppgaver')}
              </span>
              <span className="num shrink-0 text-caption text-ink-3 md:mt-2">{sentence(daysText(diffDays(due.date, today)))}{due.moved && <span className="max-md:hidden">, moved from a weekend</span>}</span>
            </li>
          ))}
        </ol>
        <p className="border-t border-line px-5 py-3 text-caption text-pretty text-ink-3 md:px-6">The usual dates, moved past weekends and public holidays where the authorities move them. Check Skatteetaten and Brønnøysundregistrene for any change, and for clients with their own deadlines.</p>
      </Card>

      <Card as="section" aria-label="Clients for the season">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed border-collapse text-body">
            <thead>
              <tr className="h-9 border-b border-line text-left text-caption font-medium text-ink-3">
                <th className="w-12 py-2 pl-5 md:pl-6"><span className="sr-only">In the season</span></th>
                <th className="py-2 pr-3 font-medium">Client</th>
                <th className="w-[124px] py-2 pr-3 font-medium">Form</th>
                {PROFILE_FLAGS.map((f) => <th key={f.key} className="w-[88px] py-2 text-center font-medium" title={f.hint}>{f.label}</th>)}
                <th className="w-24 py-2 pr-5 text-right font-medium md:pr-6" title="A rough estimate, for planning the season">Hours</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const d = drafts[c.id];
                return (
                  <tr key={c.id} className={cn('h-12 border-b border-line/70 last:border-0', d.in ? 'hover:bg-hover/40' : 'text-ink-3')}>
                    <td className="py-1.5 pl-5 align-middle md:pl-6"><input type="checkbox" className="align-middle" checked={d.in} onChange={(e) => set(c.id, { in: e.target.checked })} aria-label={`Include ${c.name}`} /></td>
                    <td className="py-1.5 pr-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ClientAvatar id={c.id} name={c.name} className={cn(!d.in && 'opacity-40')} />
                        <div className="min-w-0">
                          <p className="flex min-w-0 items-center gap-1.5">
                            <span className={cn('truncate font-medium', d.in ? 'text-ink' : 'text-ink-3')}>{c.name}</span>
                            {d.fromLastYear ? <span title="Profile from last season"><History className="size-3.5 shrink-0 text-ink-3" /></span>
                              : readRegistry(c.registry) && <span title="Form, auditor, employees and VAT from Enhetsregisteret"><Building2 className="size-3.5 shrink-0 text-ink-3" /></span>}
                          </p>
                          {d.note && d.in && <p className="truncate text-caption text-warn" title={d.note} lang="nb">Husk: {d.note}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-1.5 pr-3">
                      <Select value={d.profile.form} disabled={!d.in} aria-label={`Company form for ${c.name}`} onChange={(e) => setProfile(c.id, { form: e.target.value as CompanyForm })}>
                        {FORMS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                      </Select>
                    </td>
                    {PROFILE_FLAGS.map((f) => (
                      <td key={f.key} className="py-1.5 text-center align-middle">
                        <input type="checkbox" className="align-middle disabled:opacity-40" disabled={!d.in} checked={d.profile[f.key]}
                          onChange={(e) => setProfile(c.id, { [f.key]: e.target.checked })} aria-label={`${f.label}: ${c.name}`} />
                      </td>
                    ))}
                    <td className="py-1.5 pr-5 text-right md:pr-6">
                      <input type="number" min={0} max={500} step={0.5} value={d.hours} disabled={!d.in} aria-label={`Hours for ${c.name}`}
                        onChange={(e) => set(c.id, { hours: Math.max(0, Math.min(500, Number(e.target.value) || 0)) })}
                        className="num h-8 w-16 [appearance:textfield] rounded-lg border border-line-strong bg-surface px-2 text-right text-body transition-colors hover:border-control disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {/* In reach however long the list is; above the tab bar on a phone. */}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-line bg-band px-5 py-3 max-md:bottom-14 md:px-6">
          <p className="text-small text-ink-2"><span className="num font-semibold text-ink">{chosen.length}</span> clients, about <span className="num font-semibold text-ink">{hours}</span> hours of year-end work</p>
          <Button variant="primary" className="ml-auto max-sm:ml-0 max-sm:w-full" loading={busy} disabled={!chosen.length} onClick={() => void start()}>
            Start the {year} season <ArrowRight />
          </Button>
        </div>
      </Card>
    </div>
  );
}
