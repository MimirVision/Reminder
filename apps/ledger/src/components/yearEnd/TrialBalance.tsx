// The saldobalanse check for one client: paste the trial balance from Tripletex, and every balance-sheet account with
// a balance is matched to the document list. An account nothing documents gets a suggested document to add (to ask
// the client for, or as your own), or is marked as needing nothing. Ledger only reads what is pasted and keeps the
// balance-sheet accounts with the client's season; nothing is sent anywhere.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, CircleAlert, CircleCheck, ClipboardPaste, FileUp, Plus, RotateCcw, Scale } from 'lucide-react';
import { useStore } from '../../data/store';
import { formatDate } from '../../lib/format';
import { cellText } from '../../lib/importTasks';
import { readSheet } from '../../lib/sheet';
import { checkTb, formatAmount, readTrialBalance, suggestDoc, type TbRow } from '../../lib/trialBalance';
import type { Client } from '../../lib/types';
import { addDocs, guessGroup, MAX_DOCS, newDoc, uid, type DocFrom, type DocItem } from '../../lib/yearEndDocs';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Input, Segmented, Textarea } from '../../ui/field';
import { Dialog } from '../../ui/overlay';
import { useToast } from '../../ui/toast';
import { AccountChip, DocStatus, useDocWriter, WHO_LABEL } from './DocList';
import type { Season } from './useSeason';

const canReadClipboard = () => typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';

/** The line on a client's list: how its saldobalanse is covered, or an invitation to check it. */
export function TbStrip({ season, client, items, onOpen }: { season: Season; client: Client; items: DocItem[]; onOpen: () => void }) {
  const tb = season.current(client).tb;
  const c = useMemo(() => (tb ? checkTb(tb, items) : null), [tb, items]);
  if (!c) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-dashed border-line-strong px-3 py-2">
        <Scale className="size-4 shrink-0 text-ink-3" />
        <p className="min-w-[200px] flex-1 text-[12.5px] text-ink-2">Check the list against the saldobalanse, so no account with a balance is forgotten.</p>
        <Button size="sm" onClick={onOpen}>Check the saldobalanse…</Button>
      </div>
    );
  }
  const covered = c.documented + c.ok;
  return (
    <div role="group" aria-label="Saldobalanse" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border px-3 py-2', c.missing ? 'border-warn/40 bg-warn-soft/40' : 'border-line')}>
      {c.missing ? <CircleAlert className="size-4 shrink-0 text-warn" /> : <CircleCheck className="size-4 shrink-0 text-ok" />}
      <p className="min-w-[200px] flex-1 text-[12.5px] text-ink-2">
        {c.missing
          ? <><span className="num font-semibold text-ink">{c.missing}</span> account{c.missing === 1 ? '' : 's'} with a balance but nothing on the list</>
          : c.total ? 'Every account with a balance is documented' : 'No account with a balance in the saldobalanse'}
        <span className="text-ink-3"> · saldobalanse <span className="num">{covered}/{c.total}</span> · pasted {formatDate(tb!.on)}</span>
      </p>
      <Button size="sm" variant={c.missing ? 'primary' : 'secondary'} onClick={onOpen}>{c.missing ? 'Review' : 'Open'}</Button>
    </div>
  );
}

export function TrialBalanceDialog({ season, client, items, open, onOpenChange }: {
  season: Season; client: Client; items: DocItem[]; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} width="max-w-3xl" title={`Saldobalanse for ${client.name}`}
      description="Every balance-sheet account with a balance should have something on the list. Ledger only reads what you paste, and keeps the accounts with this client’s season.">
      {open && <TbBody key={client.id} season={season} client={client} items={items} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function TbBody({ season, client, items, onDone }: { season: Season; client: Client; items: DocItem[]; onDone: () => void }) {
  const tb = season.current(client).tb;
  const [pasting, setPasting] = useState(!tb);
  return pasting || !tb
    ? <Paste season={season} client={client} again={!!tb} onCancel={tb ? () => setPasting(false) : onDone} onChecked={() => setPasting(false)} />
    : <Result season={season} client={client} items={items} onAgain={() => setPasting(true)} onDone={onDone} />;
}

const PLACEHOLDER = `Konto	Navn	Utgående saldo
1920	Bankinnskudd	245 310,00
2400	Leverandørgjeld	-88 200,00
…`;

function Paste({ season, client, again, onCancel, onChecked }: { season: Season; client: Client; again: boolean; onCancel: () => void; onChecked: () => void }) {
  const toast = useToast();
  const { today } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const read = useMemo(() => readTrialBalance(text), [text]);

  const fromClipboard = () => navigator.clipboard.readText().then(
    (t) => (t.trim() ? setText(t) : toast.show('The clipboard is empty. Copy the saldobalanse first.')),
    () => toast.show('Your browser didn’t allow reading the clipboard. Click in the box and paste with Ctrl+V (⌘V) instead.', { tone: 'error' }));
  const readFile = async (f: File) => {
    try {
      if (/\.(txt|md|csv)$/i.test(f.name) || f.type.startsWith('text/')) setText(await f.text());
      else setText((await readSheet(f)).rows.map((r) => r.map((c) => cellText(c ?? null)).join('\t')).join('\n'));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'That file couldn’t be read.', { tone: 'error' });
    }
  };
  const check = async () => {
    setBusy(true);
    const accounts = read.accounts;
    const ok = await season.update(client, (d) => ({ ...d, tb: { on: today, accounts, ok: (d.tb?.ok ?? []).filter((a) => accounts.some((x) => x.account === a)) } }));
    setBusy(false);
    if (ok) onChecked();
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12.5px] text-ink-2">
        Open the saldobalanse for {client.name} per 31.12.{season.year} in Tripletex, and copy the table or export it to Excel. Paste it here, or choose the file.
        {again && ' The accounts you marked as needing nothing stay marked.'}
      </p>
      <Textarea aria-label="The saldobalanse" rows={8} value={text} placeholder={PLACEHOLDER} onChange={(e) => setText(e.target.value)} className="font-mono text-[12px]" />
      <div className="flex flex-wrap items-center gap-2">
        {canReadClipboard() && <Button size="sm" onClick={() => void fromClipboard()}><ClipboardPaste /> Paste from the clipboard</Button>}
        <Button size="sm" variant="ghost" onClick={() => file.current?.click()}><FileUp /> Choose a file…</Button>
        <input ref={file} type="file" hidden accept=".xlsx,.csv,.txt,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readFile(f); }} />
        <span className="text-[11.5px] text-ink-3">Excel, CSV or text</span>
      </div>
      {text.trim() && (
        <p className={cn('text-[12.5px]', read.accounts.length ? 'text-ink-2' : 'text-warn')} aria-live="polite">
          {read.accounts.length
            ? <><span className="num font-semibold text-ink">{read.accounts.length}</span> balance-sheet account{read.accounts.length === 1 ? '' : 's'} with a balance
              {(read.results > 0 || read.zero > 0) && <span className="text-ink-3"> · left out: {[read.results && `${read.results} income and cost`, read.zero && `${read.zero} at zero`].filter(Boolean).join(', ')}</span>}</>
            : 'No accounts found. Paste the table with account numbers and balances.'}
        </p>
      )}
      <div className="sticky -bottom-4 z-10 -mx-5 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!read.accounts.length} onClick={() => void check()}><Scale /> Check {read.accounts.length || ''} account{read.accounts.length === 1 ? '' : 's'}</Button>
      </div>
    </div>
  );
}

function Amount({ n }: { n: number }) {
  return <span className={cn('num shrink-0 text-right text-[12px] whitespace-nowrap', n < 0 ? 'text-ink-2' : 'text-ink')}>{formatAmount(n)}</span>;
}

function Result({ season, client, items, onAgain, onDone }: { season: Season; client: Client; items: DocItem[]; onAgain: () => void; onDone: () => void }) {
  const toast = useToast();
  const { today } = useStore();
  const write = useDocWriter(season);
  const tb = season.current(client).tb!;
  const c = useMemo(() => checkTb(tb, items), [tb, items]);
  const missing = c.rows.filter((r) => r.state === 'missing');
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [texts, setTexts] = useState<Map<string, string>>(new Map());
  const [who, setWho] = useState<Map<string, DocFrom>>(new Map());
  const [busy, setBusy] = useState(false);
  // Opened from the paste step, the dialog is scrolled down where its button was: start at the top.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { root.current?.parentElement?.scrollTo?.({ top: 0 }); }, []);
  const plan = (r: TbRow) => {
    const s = suggestDoc(r, season.year);
    return { text: texts.get(r.account) ?? s.text, from: who.get(r.account) ?? s.from };
  };
  const chosen = missing.filter((r) => !skip.has(r.account) && plan(r).text.trim());
  const room = MAX_DOCS - items.length;

  const markOk = (accounts: string[], on: boolean) => season.update(client, (d) => {
    if (!d.tb) return d;
    const ok = on ? [...new Set([...d.tb.ok, ...accounts])] : d.tb.ok.filter((a) => !accounts.includes(a));
    return { ...d, tb: { ...d.tb, ok } };
  });
  const needsNothing = (r: TbRow) => void markOk([r.account], true).then((ok) => ok && toast.show(`${r.account} ${r.name}: needs nothing`, { undo: () => { void markOk([r.account], false); } }));
  const add = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const incoming = chosen.slice(0, room).map((r) => {
      const p = plan(r);
      return newDoc(uid(), { text: p.text.trim(), account: r.account, group: guessGroup(p.text, r.account), from: p.from });
    });
    const ok = await write(client, (list) => addDocs(list, incoming).list);
    setBusy(false);
    if (ok) {
      const asks = incoming.filter((d) => d.from === 'client').length;
      toast.show(`Added ${incoming.length} to ${client.name}’s list${asks ? `: ${asks} to ask the client for` : ''}`);
    }
  };

  const documented = c.rows.filter((r) => r.state === 'documented');
  const fine = c.rows.filter((r) => r.state === 'ok');
  const share = (n: number) => `${c.total ? (n / c.total) * 100 : 0}%`;
  return (
    <div ref={root} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="text-[13px] text-ink-2"><span className="num text-[20px] font-semibold tracking-[-0.02em] text-ink">{c.documented + c.ok}</span> of <span className="num">{c.total}</span> accounts with a balance covered</p>
          <p className="text-[12px] text-ink-3">Pasted {formatDate(tb.on)} · <button onClick={onAgain} className="font-medium text-accent hover:underline">Paste a new one</button></p>
        </div>
        <div className="flex h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${c.documented} documented, ${c.ok} need nothing, ${c.missing} without documentation`}>
          <span className="h-full bg-ok" style={{ width: share(c.documented) }} />
          <span className="h-full border-l-2 border-surface bg-ink-3/45" style={{ width: share(c.ok) }} />
          <span className="h-full border-l-2 border-surface bg-warn" style={{ width: share(c.missing) }} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-3">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-ok" />Documented <span className="num text-ink-2">{c.documented}</span></span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-ink-3/45" />Needs nothing <span className="num text-ink-2">{c.ok}</span></span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-warn" />Without documentation <span className="num text-ink-2">{c.missing}</span></span>
        </div>
      </div>

      {missing.length > 0 ? (
        <section aria-label="Without documentation" className="flex flex-col gap-2">
          <div>
            <h3 className="text-[13px] font-semibold">Without documentation</h3>
            <p className="text-[12px] text-ink-3">A suggestion for each; change the wording and who provides it, then add them to the list. An account that needs nothing (like annen egenkapital) can be marked so.</p>
          </div>
          <ul className="max-h-[42vh] divide-y divide-line/60 overflow-y-auto rounded-lg border border-line">
            {missing.map((r) => {
              const p = plan(r), on = !skip.has(r.account);
              return (
                <li key={r.account} className="flex items-start gap-2.5 px-3 py-2">
                  <input type="checkbox" className="mt-[3px] size-4 shrink-0 accent-[var(--c-accent)]" checked={on} aria-label={`Add a document for ${r.account} ${r.name}`}
                    onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(r.account); else n.add(r.account); return n; })} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <AccountChip account={r.account} />
                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{r.name || '—'}</span>
                      <Amount n={r.balance} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Input value={p.text} disabled={!on} maxLength={300} aria-label={`Document for ${r.account}`} onChange={(e) => setTexts((m) => new Map(m).set(r.account, e.target.value))}
                        className="min-w-[220px] flex-1 text-[12.5px]" />
                      <Segmented label={`Who provides it for ${r.account}`} value={p.from} onChange={(f) => setWho((m) => new Map(m).set(r.account, f))}
                        options={[{ value: 'client', label: WHO_LABEL.client }, { value: 'me', label: WHO_LABEL.me }]} />
                      <Button size="sm" variant="ghost" onClick={() => needsNothing(r)}><Check /> Needs nothing</Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-ok-soft/60 px-3 py-2.5 text-[12.5px] text-ink-2"><CircleCheck className="size-4 text-ok" /> Every account with a balance is documented or needs nothing.</p>
      )}

      {documented.length > 0 && (
        <details className="group rounded-lg border border-line">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12.5px] text-ink-2 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 text-ink-3 transition-transform group-open:rotate-90" />Documented ({documented.length})
          </summary>
          <ul aria-label="Documented" className="max-h-[30vh] divide-y divide-line/50 overflow-y-auto border-t border-line/60">
            {documented.map((r) => (
              <li key={r.account} className="px-3 py-1.5">
                <div className="flex items-center gap-2"><AccountChip account={r.account} /><span className="min-w-0 flex-1 truncate text-[12.5px]">{r.name}</span><Amount n={r.balance} /></div>
                <ul className="mt-0.5 pl-1">
                  {r.docs.map((d) => (
                    <li key={d.id} className="flex items-baseline gap-2 text-[11.5px] text-ink-3">
                      <span className="min-w-0 flex-1 truncate">↳ {d.text}</span>
                      <DocStatus d={d} today={today} className="shrink-0" />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </details>
      )}
      {fine.length > 0 && (
        <details className="group rounded-lg border border-line">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12.5px] text-ink-2 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 text-ink-3 transition-transform group-open:rotate-90" />Needs nothing ({fine.length})
          </summary>
          <ul aria-label="Needs nothing" className="divide-y divide-line/50 border-t border-line/60">
            {fine.map((r) => (
              <li key={r.account} className="flex items-center gap-2 px-3 py-1">
                <AccountChip account={r.account} /><span className="min-w-0 flex-1 truncate text-[12.5px]">{r.name}</span><Amount n={r.balance} />
                <Button size="sm" variant="ghost" onClick={() => void markOk([r.account], false)} aria-label={`Undo needs nothing: ${r.account}`}><RotateCcw /> Undo</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {chosen.length > room && <p className="text-[12px] text-warn">A list holds up to {MAX_DOCS} documents: the first {Math.max(0, room)} will be added.</p>}

      <div className="sticky -bottom-4 z-10 -mx-5 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3">
        <Button variant="ghost" onClick={onDone}>Close</Button>
        {missing.length > 0 && <Button variant="primary" loading={busy} disabled={!chosen.length || room <= 0} onClick={() => void add()}><Plus /> Add {chosen.length} to the list</Button>}
      </div>
    </div>
  );
}
