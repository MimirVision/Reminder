// What is known about a client, kept beside its work: who to call, what Enhetsregisteret says, and your notes. A column
// of its own where there is room; on a phone or a narrow window it folds up above the work.
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ExternalLink, Pencil, Plus, RefreshCw } from 'lucide-react';
import { useStore } from '../data/store';
import { carryDismissed, formatOrgNumber, prettyCompanyName, readRegistry, registryPage, type RegistryInfo } from '../lib/brreg';
import { formatDate } from '../lib/format';
import type { Client } from '../lib/types';
import { IconButton } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Pill } from '../ui/badges';
import { Tip } from '../ui/tooltip';
import { useRegistryLookup } from './Registry';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-[5px] text-small">
      <dt className="w-[78px] shrink-0 text-ink-3">{label}</dt>
      <dd className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const linkCls = 'text-accent hover:underline';
const Heading = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-1 flex h-6 items-center gap-1"><h3 className="flex-1 text-small font-semibold text-ink">{children}</h3>{aside}</div>
);

/** The register's facts, as a list of what each one is. */
function facts(info: RegistryInfo): [string, string][] {
  return [
    ['Form', info.formLabel],
    ['MVA', info.vat ? 'Registered' : 'Not registered'],
    ['Employees', info.employees == null ? '' : String(info.employees)],
    ['Auditor', info.auditor ? prettyCompanyName(info.auditor) : 'None'],
    ['Last accounts', info.lastAccounts ? String(info.lastAccounts) : 'None filed'],
    ['Manager', info.manager ?? ''], ['Chair', info.chair ?? ''],
    ['Accountant', info.accountant ? prettyCompanyName(info.accountant) : ''],
    ['Industry', info.industry],
  ].filter(([, v]) => v) as [string, string][];
}

function Register({ client }: { client: Client }) {
  const { run } = useStore();
  const { busy, error, lookup } = useRegistryLookup();
  const info = readRegistry(client.registry);
  const refresh = async () => {
    const next = await lookup(client.orgNumber!);
    if (next) await run((r) => r.updateClient(client.id, { registry: carryDismissed(next, client.registry) }), { success: 'Updated from Enhetsregisteret' });
  };
  return (
    <section className="border-t border-line px-[18px] py-3.5">
      <Heading aside={
        <Tip label="Open in Brønnøysundregistrene">
          <a href={registryPage(client.orgNumber!)} target="_blank" rel="noopener noreferrer" aria-label="Open in Brønnøysundregistrene"
            className="-mr-1 inline-flex size-6 items-center justify-center rounded-md text-ink-3 hover:bg-ink/[0.06] hover:text-ink"><ExternalLink className="size-3.5" /></a>
        </Tip>
      }>Enhetsregisteret</Heading>
      {(info?.bankrupt || info?.dissolving) && (
        <p className="mb-1.5 flex flex-wrap gap-1.5">{info.bankrupt && <Pill tone="danger">Konkurs</Pill>}{info.dissolving && <Pill tone="warn">Under avvikling</Pill>}</p>
      )}
      <dl>
        <Row label="Org. number"><span className="num">{formatOrgNumber(client.orgNumber)}</span></Row>
        {info && facts(info).map(([k, v]) => <Row key={k} label={k}>{v}</Row>)}
      </dl>
      <p className="mt-1.5 flex items-center gap-1.5 text-caption text-ink-3">
        {info && <span>Fetched {formatDate(info.fetchedOn)}</span>}
        <Tip label="Sends only the organisasjonsnummer">
          <button onClick={refresh} disabled={busy} className="ml-auto inline-flex h-6 items-center gap-1.5 rounded-md px-1.5 text-small font-medium text-ink-2 hover:bg-ink/[0.06] hover:text-ink disabled:opacity-50">
            <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />{info ? 'Refresh' : 'Fetch from Brreg'}
          </button>
        </Tip>
      </p>
      {error && <p role="alert" className="mt-1 text-small text-danger">{error}</p>}
    </section>
  );
}

/** Notes are written where they are read: click, type, and they are saved when you leave the field. */
function Notes({ client }: { client: Client }) {
  const { run } = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [client.id]);
  const save = () => {
    if (draft !== null && draft !== client.notes) void run((r) => r.updateClient(client.id, { notes: draft }), { success: 'Notes saved' });
    setDraft(null);
  };
  return (
    <section className="border-t border-line px-[18px] py-3.5">
      <Heading>Notes</Heading>
      <textarea aria-label="Client notes" rows={3} maxLength={10000} value={draft ?? client.notes} onChange={(e) => setDraft(e.target.value)} onBlur={save}
        placeholder="How they send documents, deadlines to watch, who does what. Avoid sensitive personal or financial details."
        className="-mx-2 max-h-80 w-[calc(100%+16px)] resize-none rounded-md border border-transparent bg-transparent px-[7px] py-1.5 text-small leading-relaxed text-ink-2 [field-sizing:content] placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:bg-surface focus:text-ink focus:ring-3 focus:ring-accent/15 focus:outline-none" />
    </section>
  );
}

export function ClientPanel({ client, onEdit, className }: { client: Client; onEdit: () => void; className?: string }) {
  const { repo } = useStore();
  const [open, setOpen] = useState(false);
  const contact = !!(client.contactName || client.contactEmail || client.contactPhone);
  const canContact = !!repo.current;
  return (
    <Card as="section" aria-label="Client details" className={className}>
      <div className="relative flex min-h-12 items-center gap-2 px-[18px]">
        <h2 className="text-title font-semibold">Details</h2>
        <span className="min-w-0 flex-1 truncate pr-6 text-small text-ink-3 @min-[960px]:invisible">{open ? '' : [client.contactName, client.notes.split('\n')[0]].filter(Boolean).join(' · ')}</span>
        {/* Where it folds, the whole heading opens it. */}
        <button aria-expanded={open} aria-label={open ? 'Hide details' : 'Show details'} onClick={() => setOpen(!open)}
          className="absolute inset-0 flex items-center justify-end pr-[18px] text-ink-3 @min-[960px]:hidden"><ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} /></button>
        <IconButton label="Edit details" size="sm" onClick={onEdit} className="-mr-1 @max-[960px]:hidden"><Pencil /></IconButton>
      </div>
      <div className={cn(!open && '@max-[960px]:hidden')}>
        <div className="px-[18px] pb-3">
          <dl>
            {client.contactName && <Row label="Contact">{client.contactName}</Row>}
            {client.contactEmail && <Row label="Email"><a href={`mailto:${client.contactEmail}`} className={linkCls}>{client.contactEmail}</a></Row>}
            {client.contactPhone && <Row label="Phone"><a href={`tel:${client.contactPhone.replace(/\s/g, '')}`} className={cn(linkCls, 'num')}>{client.contactPhone}</a></Row>}
            {client.reference && <Row label="Reference"><span className="num">{client.reference}</span></Row>}
          </dl>
          {canContact && (!contact || !client.orgNumber) && client.status === 'active' && (
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {!contact && <button onClick={onEdit} className="inline-flex h-6 items-center gap-1.5 text-small font-medium text-ink-3 hover:text-ink"><Plus className="size-3.5" />Contact person</button>}
              {!client.orgNumber && repo.registry && <button onClick={onEdit} className="inline-flex h-6 items-center gap-1.5 text-small font-medium text-ink-3 hover:text-ink"><Plus className="size-3.5" />Org. number</button>}
            </div>
          )}
        </div>
        {repo.registry && client.orgNumber && <Register client={client} />}
        <Notes client={client} />
      </div>
    </Card>
  );
}
