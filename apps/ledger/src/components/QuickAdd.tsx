// The fastest way to add work: type one line, press Enter. Recognised parts (client, date, priority, tags) appear as
// chips as you type, so you can see exactly what will be saved, and each chip can be changed with a click.
import { useMemo, useRef, useState } from 'react';
import { Building2, CalendarDays, CornerDownLeft, Hash, Plus, X, Users } from 'lucide-react';
import { useStore } from '../data/store';
import type { ISODate } from '../lib/dates';
import { formatDue } from '../lib/format';
import { PRIORITY_LABEL } from '../lib/labels';
import { parseQuickAdd } from '../lib/quickadd';
import { PRIORITIES, type Priority, type TaskStatus } from '../lib/types';
import { Popover as P } from 'radix-ui';
import { ClientAvatar } from '../ui/avatar';
import { PriorityIcon, PriorityLabel } from '../ui/badges';
import { PHONE, useMedia } from '../lib/media';
import { cn } from '../ui/cn';
import { DatePicker } from '../ui/datepicker';
import { Menu, MenuItem, Popover, useClosePanel } from '../ui/overlay';
import { useToast } from '../ui/toast';
import { fromLines } from './Checklist';
import { fromMinutes, toMinutes } from '../lib/meetings';
import { useUI } from './ui-state';
import { byName } from '../lib/names';

const chip = 'inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-small transition-colors [&_svg]:size-3.5';
const set = 'border-line-strong bg-surface text-ink hover:border-control';
const unset = 'border-line text-ink-3 hover:border-line-strong hover:text-ink';

export function QuickAdd({ clientId: fixedClient, dueDate: defaultDue, status = 'todo', placeholder, autoFocus, className, variant = 'box', slim }: {
  clientId?: string; dueDate?: ISODate; status?: TaskStatus; placeholder?: string; autoFocus?: boolean; className?: string;
  /** 'box' stands alone; 'row' sits inside a list as its first row, like ClickUp's "+ Add task". */
  variant?: 'box' | 'row';
  /** A box one line tall: the chips sit at the end of the line, and only take a line of their own where it is narrow. */
  slim?: boolean;
}) {
  const { snap, today, clientById, run, repo } = useStore();
  const ui = useUI();
  const toast = useToast();
  const [text, setText] = useState('');
  const [manualClient, setManualClient] = useState<string | null>(null);
  const [manualDue, setManualDue] = useState<ISODate | null>(null);
  const [manualPriority, setManualPriority] = useState<Priority | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // After choosing a part you go on typing; on a phone that would only bring the keyboard up over what was chosen.
  const phone = useMedia(PHONE);
  const goOn = () => { if (!phone) input.current?.focus(); };

  const active = useMemo(() => snap.clients.filter((c) => c.status === 'active').sort(byName), [snap.clients]);
  const parsed = useMemo(() => parseQuickAdd(text, snap.clients, today), [text, snap.clients, today]);
  const clientId = fixedClient ?? manualClient ?? parsed.clientId;
  const due = manualDue ?? parsed.due ?? defaultDue ?? today;
  const priority = manualPriority ?? parsed.priority ?? 'normal';
  const client = clientId ? clientById.get(clientId) : undefined;

  // "@nor" → suggest clients while the last word is a mention.
  const mention = !fixedClient ? /(?:^|\s)@([^\s@]*)$/.exec(text)?.[1] : undefined;
  const suggestions = useMemo(() => {
    if (mention === undefined) return [];
    const q = mention.toLowerCase();
    return active.filter((c) => !q || c.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || c.name.toLowerCase().startsWith(q) || c.reference?.toLowerCase().startsWith(q)).slice(0, 6);
  }, [mention, active]);

  const complete = (id: string) => {
    setManualClient(id);
    setText((t) => t.replace(/(?:^|\s)@[^\s@]*$/, '').trimEnd() + ' ');
    setPick(0);
    input.current?.focus();
  };

  const reset = () => { setText(''); setManualClient(null); setManualDue(null); setManualPriority(null); setTried(false); };

  // Enter pressed twice (or held down) must add one task, not two: the state updates too late to stop the second.
  const inFlight = useRef(false);
  const submit = async () => {
    setTried(true);
    if (!parsed.title || !clientId || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const created = await run((r) => r.createOccurrence({
      clientId, scheduleId: null, title: parsed.title, description: '', taskType: 'follow_up', periodKey: null, periodStart: null, periodEnd: null,
      dueDate: due, scheduledDueDate: null, status, priority, tags: parsed.tags,
      checklist: fromLines(snap.workspace.settings.checklistTemplates?.follow_up),
    }), { quiet: false });
    inFlight.current = false;
    setBusy(false);
    if (created) {
      toast.show(`Added for ${client?.name ?? 'client'}, due ${formatDue(due, today).toLowerCase()}`, {});
      reset();
      input.current?.focus();
    }
  };

  // A line with a time of day ("Call Nordvik fri 10:00") can be booked as a meeting instead, one hour by default.
  const canMeet = repo.meetings && !!parsed.time && !!parsed.title;
  const bookMeeting = async () => {
    if (!canMeet || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const start = parsed.time!;
    const ok = await run((r) => r.createMeeting({
      clientId: clientId ?? null, title: parsed.title, date: due, start, end: fromMinutes(Math.min(toMinutes(start) + 60, 23 * 60 + 59)), location: '', notes: '',
    }), { success: `Meeting booked: ${formatDue(due, today).toLowerCase()} at ${start}` });
    inFlight.current = false;
    setBusy(false);
    if (ok) { reset(); input.current?.focus(); }
  };

  /** Types the sign for you, so the shorthand is learnt by using it. */
  const sign = (c: string) => {
    setText((t) => (t && !t.endsWith(' ') ? `${t} ${c}` : t + c));
    requestAnimationFrame(() => { const el = input.current; el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); });
  };

  const missingClient = tried && !clientId && !!parsed.title;
  const hasText = text.trim().length > 0;

  return (
    <div className={cn(variant === 'box'
      ? cn('@container flex rounded-xl border bg-surface shadow-card transition-[border-color,box-shadow]', hasText ? 'border-accent/50 ring-3 ring-accent/10' : 'border-line hover:border-line-strong focus-within:border-accent/50 focus-within:ring-3 focus-within:ring-accent/10', slim ? 'group/qa flex-wrap items-center' : 'flex-col')
      : cn('transition-colors', hasText ? 'bg-accent-soft/30' : 'hover:bg-hover/50 focus-within:bg-accent-soft/20'), className)}>
      <div className={cn('relative flex items-center', variant === 'box' ? cn('min-h-12 flex-1 gap-3 pr-3 pl-[18px]', slim && 'min-w-[min(100%,380px)]') : 'gap-3 pr-3 pl-3')}>
        {/* In a row the plus sits where the tasks below have their circle, so the text lines up with their titles. */}
        <span className={cn('flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors', hasText ? 'border-accent text-accent' : 'border-dashed border-control text-ink-3')}><Plus className="size-3" strokeWidth={2.4} /></span>
        <input
          ref={input}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => { setText(e.target.value); setPick(0); setTried(false); }}
          onKeyDown={(e) => {
            if (suggestions.length) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => (p + 1) % suggestions.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => (p - 1 + suggestions.length) % suggestions.length); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); complete(suggestions[pick].id); return; }
            }
            if (e.key === 'Enter') { e.preventDefault(); void submit(); }
            if (e.key === 'Escape') { if (hasText) { e.stopPropagation(); reset(); } else input.current?.blur(); }
          }}
          placeholder={placeholder ?? (variant === 'row' ? 'Add task' : fixedClient ? 'Add a task, e.g. “Send year-end questions fri !high”' : 'Add a task, e.g. “Chase receipts @nordvik fri”')}
          aria-label="Quick add a task"
          role="combobox"
          aria-expanded={suggestions.length > 0}
          aria-controls="quickadd-clients"
          className={cn('min-w-0 flex-1 bg-transparent placeholder:text-ink-3 focus:outline-none', variant === 'box' ? 'h-12 text-title' : 'h-[38px] text-body')}
        />
        {hasText && (
          <button onClick={() => void submit()} disabled={busy}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-accent px-2.5 text-small font-medium text-on-accent shadow-fill transition-colors hover:bg-accent-hover disabled:opacity-50">
            Add <CornerDownLeft className="size-3.5" />
          </button>
        )}
        {/* Floats in a portal, anchored to the input, so a short table can't clip it. Focus stays in the input. */}
        <P.Root open={suggestions.length > 0}>
          <P.Anchor className="absolute bottom-0 left-8" />
          <P.Portal>
            <P.Content align="start" sideOffset={4} onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}
              className="z-50 w-72 animate-pop-in rounded-lg bg-surface p-1 shadow-pop">
          <ul id="quickadd-clients" role="listbox">
            {suggestions.map((c, i) => (
              <li key={c.id} role="option" aria-selected={i === pick}>
                <button onMouseDown={(e) => { e.preventDefault(); complete(c.id); }} onMouseMove={() => setPick(i)}
                  className={cn('flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-body', i === pick && 'bg-hover')}>
                  <ClientAvatar id={c.id} name={c.name} size="xs" />
                  <span className="truncate">{c.name}</span>
                  {c.reference && <span className="ml-auto text-caption text-ink-3">{c.reference}</span>}
                </button>
              </li>
            ))}
          </ul>
            </P.Content>
          </P.Portal>
        </P.Root>
      </div>

      {/* What will be saved, each part one click from being changed. The box always shows them; a row, once you type. */}
      {(variant === 'box' || hasText || tried) && (
        <div className={cn('flex flex-wrap items-center gap-1.5', variant !== 'box' ? 'pt-0.5 pr-3 pb-2.5 pl-[42px]' : slim
          ? cn('pr-3.5 @max-3xl:w-full @max-3xl:px-3.5 @max-3xl:pb-3 @3xl:max-w-[62%] @3xl:justify-end', !hasText && !tried && '@max-3xl:hidden @max-3xl:group-focus-within/qa:flex @max-3xl:group-has-data-[state=open]/qa:flex') : 'px-3.5 pb-3')}>
          {canMeet && (
            <button type="button" onClick={() => void bookMeeting()} disabled={busy}
              className={cn(chip, 'border-accent/40 bg-accent-soft text-accent-ink hover:border-accent')}>
              <Users />Book as meeting at {parsed.time}
            </button>
          )}
          {fixedClient ? (variant === 'row' || hasText) && client && (
            <span className={cn(chip, 'border-line text-ink-2')}><ClientAvatar id={client.id} name={client.name} size="xs" className="-ml-1 scale-[0.85]" />{client.name}</span>
          ) : (
            <Popover label="Choose a client" align="start" trigger={
              <button type="button" className={cn(chip, clientId ? set : missingClient ? 'border-danger/50 bg-danger-soft text-danger' : unset)}>
                {client ? <ClientAvatar id={client.id} name={client.name} size="xs" className="-ml-1 scale-[0.85]" /> : <Building2 />}{client ? client.name : missingClient ? 'Choose a client' : 'Client'}
                {manualClient && <X className="opacity-60" onClick={(e) => { e.stopPropagation(); setManualClient(null); }} />}
              </button>
            }>
              <ClientPicker clients={active} onPick={(id) => { setManualClient(id); goOn(); }} />
            </Popover>
          )}
          <DatePicker value={due} today={today} onChange={(d) => { setManualDue(d); goOn(); }} trigger={
            <button type="button" className={cn(chip, hasText || manualDue ? set : unset, due < today && 'text-danger')}><CalendarDays />{formatDue(due, today)}</button>
          } />
          <Menu label="Priority" trigger={
            <button type="button" className={cn(chip, priority === 'normal' ? unset : set)}><PriorityIcon priority={priority} />{priority === 'normal' ? 'Priority' : PRIORITY_LABEL[priority]}</button>
          }>
            {PRIORITIES.map((p) => <MenuItem key={p} checked={p === priority} onSelect={() => { setManualPriority(p); goOn(); }}><PriorityLabel priority={p} /></MenuItem>)}
          </Menu>
          {parsed.tags.map((t) => <span key={t} className={cn(chip, set)}><Hash />{t}</span>)}
          {!parsed.tags.length && <button type="button" onClick={() => sign('#')} className={cn(chip, unset, 'max-sm:hidden')}><Hash />Tag</button>}
          {(hasText || missingClient || !slim) && <span className={cn('text-caption text-ink-3', !slim && 'ml-auto')}>
            {missingClient ? <span className="text-danger">Add a client: type @ and a name, or pick one.</span>
              : hasText ? <button type="button" className="rounded font-medium text-ink-2 underline-offset-2 hover:underline" onClick={() => { ui.openNewTask({ clientId: clientId ?? undefined, dueDate: due, title: parsed.title }); reset(); }}>More options</button>
              : !slim && <span className="hidden @2xl:inline">or just type <span className="code">{fixedClient ? 'fri' : '@client fri'}</span>, <span className="code">15.11</span>, <span className="code">!high</span>, <span className="code">#tag</span></span>}
          </span>}
        </div>
      )}
    </div>
  );
}

function ClientPicker({ clients, onPick }: { clients: { id: string; name: string; reference: string | null }[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const closePanel = useClosePanel();
  const pick = (id: string) => { onPick(id); closePanel(); };
  // Not on a phone: the keyboard would cover the list before it is seen.
  const phone = useMedia(PHONE);
  const shown = clients.filter((c) => `${c.name} ${c.reference ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="w-72 p-1 max-md:px-3">
      <input autoFocus={!phone} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a client…" aria-label="Find a client"
        onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) pick(shown[0].id); }}
        className="mb-1 h-8 w-full rounded-md bg-sunken px-2.5 text-body placeholder:text-ink-3 focus:outline-none max-md:h-11" />
      <div className="max-h-64 overflow-y-auto max-md:h-[58dvh] max-md:max-h-none">
        {shown.map((c) => (
          <button key={c.id} onClick={() => pick(c.id)} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-body hover:bg-hover max-md:h-11">
            <ClientAvatar id={c.id} name={c.name} size="xs" /><span className="truncate">{c.name}</span>{c.reference && <span className="ml-auto text-caption text-ink-3">{c.reference}</span>}
          </button>
        ))}
        {!shown.length && <p className="px-2 py-3 text-small text-ink-3">No matching client.</p>}
      </div>
    </div>
  );
}
