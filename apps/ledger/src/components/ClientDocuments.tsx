// Documents to collect from a client: bank statements, signed letters, inventory sheets. Each is requested, then
// received; the list shows what is still outstanding and since when.
import { useState } from 'react';
import { ChevronRight, CircleCheck, FileText, Mail, Plus, X } from 'lucide-react';
import { useStore } from '../data/store';
import { diffDays, type ISODate } from '../lib/dates';
import { formatDate } from '../lib/format';
import type { Client, ClientDocument } from '../lib/types';
import { Button, IconButton } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { EmptyState } from '../ui/states';
import { newItemId } from './Checklist';
import { RequestDocumentsDialog } from './RequestDocuments';

export const outstanding = (c: Pick<Client, 'documents'> | undefined) => (c?.documents ?? []).filter((d) => !d.received);

export function ClientDocuments({ client, disabled }: { client: Client; disabled?: boolean }) {
  const { run, today } = useStore();
  const [text, setText] = useState('');
  const [showReceived, setShowReceived] = useState(false);
  const [asking, setAsking] = useState(false);
  const docs = client.documents ?? [];
  const open = docs.filter((d) => !d.received);
  const received = docs.filter((d) => d.received);

  const save = (next: ClientDocument[], success?: string) => run((r) => r.updateClient(client.id, { documents: next }), { success });
  const add = () => {
    const t = text.trim().slice(0, 300);
    if (!t || docs.length >= 100) return;
    setText('');
    void save([...docs, { id: newItemId(), text: t, received: false, requestedOn: today, receivedOn: null }]);
  };
  const toggle = (d: ClientDocument) => void save(docs.map((x) => (x.id === d.id
    ? { ...x, received: !x.received, receivedOn: x.received ? null : today } : x)), d.received ? 'Marked as outstanding' : `Received: ${d.text}`);
  const remove = (d: ClientDocument) => void save(docs.filter((x) => x.id !== d.id), 'Document removed');

  const row = (d: ClientDocument) => (
    <li key={d.id} className="group flex min-h-(--row-h) items-center gap-3 py-1.5 pr-3 pl-[18px]">
      <input type="checkbox" checked={d.received} disabled={disabled} aria-label={`${d.received ? 'Mark as outstanding' : 'Mark as received'}: ${d.text}`} onChange={() => toggle(d)} />
      <span className={cn('min-w-0 flex-1 truncate text-body', d.received && 'text-ink-3')}>{d.text}</span>
      <span className="num shrink-0 text-small text-ink-3">
        {d.received ? (d.receivedOn ? `Received ${formatDate(d.receivedOn)}` : 'Received') : d.requestedOn ? <Waiting since={d.requestedOn} today={today} /> : 'Requested'}
      </span>
      {!disabled && (
        <IconButton label={`Remove ${d.text}`} title="Remove" size="sm" onClick={() => remove(d)} className="opacity-0 group-hover:opacity-100 hover:!text-danger focus-visible:opacity-100 pointer-coarse:opacity-100"><X /></IconButton>
      )}
    </li>
  );

  return (
    <Card>
      {!disabled && (
        <div className="flex items-center gap-2.5 border-b border-line pr-2.5 pl-[18px] transition-colors focus-within:bg-hover/50">
          <Plus className="size-4 shrink-0 text-ink-3" />
          <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
            placeholder="Request a document… e.g. “Bank statements, October”" aria-label="Request a document"
            className="h-11 min-w-0 flex-1 bg-transparent text-body placeholder:text-ink-3 focus:outline-none" />
          {text.trim() ? <Button size="sm" variant="primary" onClick={add}>Add</Button>
            : open.length > 0 && <Button size="sm" onClick={() => setAsking(true)}><Mail /> Request by email</Button>}
        </div>
      )}
      {asking && <RequestDocumentsDialog client={client} open onOpenChange={setAsking} />}
      {docs.length === 0 ? (
        <EmptyState compact icon={FileText} title="No documents requested" body="Keep track of what you’re waiting for from this client: statements, signed letters, exports." />
      ) : (
        <>
          {open.length > 0 ? <ul className="divide-y divide-line/70" aria-label="Outstanding documents">{open.map(row)}</ul>
            : <p className="flex items-center gap-2.5 px-[18px] py-3 text-body text-ink-2"><CircleCheck className="size-4 text-ok" />Everything requested has arrived.</p>}
          {received.length > 0 && (
            <>
              <button onClick={() => setShowReceived((v) => !v)} aria-expanded={showReceived}
                className="flex h-9 w-full items-center gap-2 border-t border-line bg-band px-[18px] text-left text-small font-medium text-ink-2 hover:text-ink">
                <ChevronRight className={cn('size-3.5 text-ink-3 transition-transform', showReceived && 'rotate-90')} />Received <span className="num font-normal text-ink-3">{received.length}</span>
              </button>
              {showReceived && <ul className="divide-y divide-line/70 border-t border-line" aria-label="Received documents">{received.map(row)}</ul>}
            </>
          )}
        </>
      )}
    </Card>
  );
}

function Waiting({ since, today }: { since: ISODate; today: ISODate }) {
  const n = Math.max(0, diffDays(today, since));
  return <span className={n >= 7 ? 'text-warn' : undefined} title={`Requested ${formatDate(since)}`}>{n === 0 ? 'Requested today' : `Requested ${n}d ago`}</span>;
}
