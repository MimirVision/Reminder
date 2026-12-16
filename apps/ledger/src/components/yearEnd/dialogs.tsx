// The season's dialogs: creating tasks for the steps that have none, the season's settings, and adding clients.
import { readRegistry } from '../../lib/brreg';
import { useMemo, useState } from 'react';
import { useStore } from '../../data/store';
import type { NewOccurrence } from '../../data/repo';
import { isISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import type { Client } from '../../lib/types';
import { MILESTONE, MILESTONES, missingTasks, newYearEnd, onDay, type MilestoneKey, type SeasonSettings } from '../../lib/yearEnd';
import { Button } from '../../ui/button';
import { Checkbox, Input } from '../../ui/field';
import { Confirm, Dialog } from '../../ui/overlay';
import type { Season } from './useSeason';

const DEFAULT_KEYS: MilestoneKey[] = ['payroll', 'shareholders', 'closing', 'taxReturn', 'approved', 'filed'];

/** Tasks for the steps no task follows yet, so they show in My Tasks, the calendar and reminders like any other work. */
export function CreateTasksDialog({ season, open, onOpenChange }: { season: Season; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { run, repo, clientById } = useStore();
  const [keys, setKeys] = useState<MilestoneKey[]>(DEFAULT_KEYS);
  const [chain, setChain] = useState(true);
  const list = useMemo(() => missingTasks(season.rows.map((r) => ({ clientId: r.client.id, year: season.year, profile: r.data.profile, views: r.views })), keys), [season.rows, season.year, keys]);
  const clients = new Set(list.map((t) => t.clientId)).size;
  const create = async () => {
    const rows: NewOccurrence[] = [];
    let prev: { clientId: string; id: string } | null = null;
    for (const t of list) {
      const id = crypto.randomUUID();
      rows.push({
        id, clientId: t.clientId, scheduleId: null, title: t.title, description: `${MILESTONE[t.key].hint(season.rows.find((r) => r.client.id === t.clientId)!.data.profile)}\n\nFrom Årsoppgjør ${season.year}.`,
        taskType: t.taskType, periodKey: null, periodStart: `${season.year}-01-01`, periodEnd: `${season.year}-12-31`, dueDate: t.dueDate, scheduledDueDate: null,
        status: 'todo', priority: MILESTONE[t.key].kind === 'deadline' ? 'high' : 'normal', tags: ['årsoppgjør'],
        ...(chain && repo.flow && prev?.clientId === t.clientId ? { afterId: prev.id } : {}),
      });
      prev = { clientId: t.clientId, id };
    }
    await run((r) => r.createOccurrences(rows), { success: `Created ${rows.length} task${rows.length === 1 ? '' : 's'} for ${clients} client${clients === 1 ? '' : 's'}` });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Create tasks for the steps" width="max-w-lg"
      description="One task per step for each client that has no task for it yet, due on the step’s date. They link back to the season automatically."
      footer={<>
        <Button onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="primary" disabled={!list.length} onClick={() => void create().then(() => onOpenChange(false))}>Create {list.length} task{list.length === 1 ? '' : 's'}</Button>
      </>}>
      <div className="flex flex-col gap-2">
        {MILESTONES.filter((m) => m.key !== 'docs').map((m) => {
          const n = missingTasks(season.rows.map((r) => ({ clientId: r.client.id, year: season.year, profile: r.data.profile, views: r.views })), [m.key]).length;
          return (
            <Checkbox key={m.key} checked={keys.includes(m.key)} onChange={(v) => setKeys(v ? [...keys, m.key] : keys.filter((k) => k !== m.key))}
              label={<span className="flex items-baseline gap-2">{m.short}<span className="text-[11.5px] text-ink-3">{m.kind === 'deadline' ? 'deadline' : 'your target'}</span></span>}
              description={n ? `${n} client${n === 1 ? '' : 's'} without a task` : 'Every client has one'} />
          );
        })}
        {repo.flow && <div className="mt-2 border-t border-line pt-3"><Checkbox checked={chain} onChange={setChain} label="Link each client’s tasks as steps" description="Each waits for the one before it, so My Tasks shows what is ready to work on." /></div>}
        {list.length > 0 && <p className="mt-1 text-[12px] text-ink-3">e.g. “{list[0].title}” for {clientById.get(list[0].clientId)?.name}, due {formatDate(list[0].dueDate)}.</p>}
      </div>
    </Dialog>
  );
}

export function SeasonSettingsDialog({ season, open, onOpenChange }: { season: Season; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { saveSettings, run } = useStore();
  const { year } = season;
  const [s, setS] = useState<SeasonSettings>(season.settings);
  const [remove, setRemove] = useState(false);
  const [forOpen, setForOpen] = useState(false);
  if (open !== forOpen) { setForOpen(open); if (open) setS(season.settings); }
  const md = (d: string) => d.slice(5);
  const targets = MILESTONES.filter((m) => m.kind === 'target');
  const P = { form: 'AS' as const, audited: false, employees: false, vat: false, inventory: false, projects: false, car: false };
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} title="Season settings" width="max-w-lg"
        description="How much time you have, when you start, how long clients have to send documents, and your own targets. Statutory deadlines can’t be changed here; set an own date on a client’s step for an extension."
        footer={<>
          <Button variant="ghost" className="mr-auto text-danger" onClick={() => setRemove(true)}>Remove the {year} season…</Button>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" onClick={() => void saveSettings({ yearEnd: s }).then((ok) => ok && onOpenChange(false))}>Save</Button>
        </>}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-ink-2">Hours a week for the year-end
              <Input type="number" min={1} max={80} value={s.capacity} onChange={(e) => setS({ ...s, capacity: Math.max(1, Math.min(80, Math.round(Number(e.target.value) || 1))) })} className="num" />
            </label>
            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-ink-2">Start closing books from
              <Input type="date" value={onDay(year + 1, s.earliest)} onChange={(e) => isISODate(e.target.value) && setS({ ...s, earliest: md(e.target.value) })} className="num" />
            </label>
          </div>
          <div className="flex flex-col gap-2.5">
            <p className="text-[12.5px] font-medium text-ink-2">Documents from clients</p>
            <label className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
              Clients get
              <Input type="number" min={1} max={90} aria-label="Days to send the documents" value={s.docsDays} className="num h-7 w-16"
                onChange={(e) => setS({ ...s, docsDays: Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 1))) })} />
              days to send them, unless you give another date when you ask.
            </label>
            <p className="-mt-1 text-[11.5px] text-ink-3">Asked before the year ends, the days count from 1 January: the year’s statements and balances only exist from then.</p>
            <Checkbox checked={s.followUp} onChange={(v) => setS({ ...s, followUp: v })} label="Remind me on the deadline"
              description="Asking adds a follow-up task due that day: a notification and the morning summary remind you. It is done by itself once everything has come in." />
          </div>
          <div>
            <p className="mb-2 text-[12.5px] font-medium text-ink-2">Your targets</p>
            <div className="flex flex-col gap-2">
              {targets.map((m) => {
                const own = s.targets[m.key];
                return (
                  <div key={m.key} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 text-[12.5px] leading-snug">
                      {m.label(P)}
                      {(m.key === 'closing' || m.key === 'accounts') && <span className="block text-[11.5px] text-ink-3">Audited clients: a month earlier, unless you set your own</span>}
                    </span>
                    <div className="w-40 shrink-0"><Input type="date" aria-label={m.label(P)} value={onDay(year + 1, own ?? m.md(P))} onChange={(e) => isISODate(e.target.value) && setS({ ...s, targets: { ...s.targets, [m.key]: md(e.target.value) } })} className="num" /></div>
                    <div className="w-14 shrink-0">{own && <Button size="sm" variant="ghost" onClick={() => { const t = { ...s.targets }; delete t[m.key]; setS({ ...s, targets: t }); }}>Reset</Button>}</div>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11.5px] text-ink-3">An own target applies to every client, audited or not.</p>
          </div>
        </div>
      </Dialog>
      <Confirm open={remove} onOpenChange={setRemove} title={`Remove the ${year} season?`} confirmLabel="Remove season"
        body={`Every client’s ${year} year-end is removed: profiles, states set by hand, checklists, plans and notes. Tasks and documents stay. This can’t be undone.`}
        onConfirm={async () => { await run((r) => r.deleteYearEnds(year), { success: `The ${year} season was removed` }); onOpenChange(false); }} />
    </>
  );
}

export function AddClientsDialog({ season, open, onOpenChange }: { season: Season; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { snap } = useStore();
  const inSeason = new Set(season.rows.map((r) => r.client.id));
  const candidates = snap.clients.filter((c) => c.status === 'active' && !inSeason.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const add = async () => {
    const cs = candidates.filter((c) => picked.has(c.id));
    const ok = await season.updateMany(cs, (_d, c: Client) => {
      const existing = season.read(c, season.year);
      return existing ? { ...existing, inScope: true } : { ...newYearEnd(season.guess(c), season.read(c, season.year - 1), readRegistry(c.registry)?.chair, season.year), inScope: true };
    });
    if (ok) { setPicked(new Set()); onOpenChange(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Add clients to the ${season.year} season`} width="max-w-md"
      footer={<><Button onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" disabled={!picked.size} onClick={() => void add()}>Add {picked.size || ''}</Button></>}>
      {candidates.length ? (
        <div className="flex flex-col gap-2">
          {candidates.map((c) => (
            <Checkbox key={c.id} checked={picked.has(c.id)} label={c.name}
              description={season.excluded.some((x) => x.client.id === c.id) ? 'Left out earlier' : undefined}
              onChange={(v) => setPicked((s) => { const n = new Set(s); if (v) n.add(c.id); else n.delete(c.id); return n; })} />
          ))}
        </div>
      ) : <p className="text-[13px] text-ink-3">Every active client is in the season.</p>}
    </Dialog>
  );
}

