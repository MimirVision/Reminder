import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { initials } from '../core/format.ts';
import { isWhole, joined, recipients, suggestPeople, type Person, type Recipient } from '../core/people.ts';
import { avatarHue, Icon } from './ui.tsx';

/** More people than this are folded up to a number while the field is not being used. */
const SHOWN = 8;

/**
 * A field for the people a message goes to. The ones who are in it are tags with their name (a tap turns one back into its address, to look at or to
 * correct, and its x takes the person out); what is typed after them suggests who it could be, right under the field: a tap picks one, and so do Enter
 * and Tab (the arrow keys choose another, Escape puts the list away). `value` is one line of text, "maja@x.no, ola@y.no, ka", the way it is kept in a draft.
 */
export function PeopleField({ label, value, onChange, lists, names, taken, fixed, placeholder, autoFocus, children }: {
  label: string; value: string; onChange: (v: string) => void; lists: readonly (readonly Person[])[]; names: ReadonlyMap<string, string>; taken: ReadonlySet<string>; /** somebody who cannot be taken out (yet) */ fixed?: string; placeholder?: string; autoFocus?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [shut, setShut] = useState(false);     // Escape: no list until something else is typed
  const [armed, setArmed] = useState(false);   // Backspace in the empty field marks the last person, and the next one takes them out: nobody goes by accident
  const [at, setAt] = useState(0);
  const { list, rest } = useMemo(() => {
    const r = recipients(value);
    // An address that was not ended with a comma (an answer, a draft) is a person too, except while it is being typed.
    return !focused && isWhole(r.rest) ? recipients(`${value},`) : r;
  }, [value, focused]);
  const raws = list.map((r) => r.raw), typed = rest.trim();
  const found = useMemo(() => (focused && !shut && typed && !isWhole(typed) ? suggestPeople(typed, lists, taken) : []), [focused, shut, typed, lists, taken]);
  useEffect(() => { setAt(0); setShut(false); if (typed) setArmed(false); }, [typed]);

  const stuck = (r: Recipient) => !!fixed && r.address === fixed;
  const put = (people: string[], text = '') => { setArmed(false); onChange(joined(people, text)); };
  const toEnd = () => setTimeout(() => { const el = input.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
  const pick = (p: Person) => { put([...raws, p.address]); toEnd(); };
  const edit = (i: number) => { put([...raws.filter((_, j) => j !== i), ...(typed ? [typed] : [])], raws[i]); toEnd(); };
  /** A whole address at the end becomes a person: when the field is entered or left, and when Enter is pressed. */
  const settle = () => { const r = recipients(value); if (isWhole(r.rest)) put([...r.list.map((x) => x.raw), r.rest.trim()]); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    if (e.key === 'Backspace' && !rest && list.length && !stuck(list[list.length - 1])) { e.preventDefault(); if (e.repeat) return; if (armed) put(raws.slice(0, -1)); else setArmed(true); return; }
    if (armed) { setArmed(false); if (e.key === 'Escape') { e.stopPropagation(); return; } }
    if (!found.length) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (isWhole(rest)) { settle(); return; }
      // Nothing more to add: on to the next field, like the "next" key of the phone says.
      const all = [...(input.current?.closest('.letter')?.querySelectorAll<HTMLElement>('input:not([type="file"]), textarea') ?? [])];
      all[all.indexOf(input.current!) + 1]?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length); }
    else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); pick(found[Math.min(at, found.length - 1)]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setShut(true); }
  };
  /** A list copied from a spreadsheet or another mail comes with line breaks, which a field like this would drop, gluing the addresses together. */
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const t = e.clipboardData.getData('text'), el = e.currentTarget;
    if (!/[\r\n\t]|^\s*mailto:/i.test(t)) return;
    e.preventDefault();
    const clean = t.trim().replace(/^mailto:([^?]*).*$/is, '$1').replace(/[\r\n\t]+/g, ', ');
    put(raws, rest.slice(0, el.selectionStart ?? rest.length) + clean + rest.slice(el.selectionEnd ?? rest.length));
  };

  const open = found.length > 0;
  const lost = !focused && !!typed; // left in the field and no address: nothing would be sent to it
  const shown = focused || list.length <= SHOWN ? list : list.slice(0, SHOWN - 1);
  const call = (r: Recipient) => (r.name && !r.name.includes('@') ? r.name : names.get(r.address) ?? '');
  const twice = new Set(list.map(call).filter((n, i, all) => n && all.indexOf(n) !== i)); // two people (or two addresses) with one name: their addresses tell them apart
  return (
    <>
      <div className="f who">
        <span className="k">{label}</span>
        <div className={`tos${focused ? ' on' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) toEnd(); }}>
          {shown.map((r, i) => <Tag key={`${r.raw}-${i}`} r={r} name={call(r)} text={(twice.has(call(r)) ? '' : call(r)) || r.address || r.raw} marked={armed && i === list.length - 1} {...(stuck(r) ? {} : { onEdit: () => edit(i), onRemove: () => { put(raws.filter((_, j) => j !== i), rest); if (focused) toEnd(); } })} />)}
          {shown.length < list.length && <button type="button" className="rc more" onClick={toEnd}>{list.length - shown.length} more</button>}
          <input ref={input} className={`${!rest && list.length ? 'idle' : ''}${lost ? ' lost' : ''}`} aria-label={label} aria-invalid={lost || undefined} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? id : undefined} aria-activedescendant={open ? `${id}-${Math.min(at, found.length - 1)}` : undefined}
            inputMode="email" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="next" autoFocus={autoFocus} placeholder={list.length ? '' : placeholder}
            value={rest} onChange={(e) => put(raws, e.target.value)} onKeyDown={onKey} onPaste={onPaste}
            onFocus={() => { settle(); setShut(false); setFocused(true); }} onBlur={() => { settle(); setArmed(false); setTimeout(() => setFocused(input.current === document.activeElement), 150); }} />
        </div>
        {children}
      </div>
      {lost && <p className="f-note" role="status">This name has no address. Tap it to choose a person, or write the address.</p>}
      {open && (
        <div className="sugg" role="listbox" id={id} aria-label="Suggestions">
          {found.map((p, i) => (
            <button key={p.address} id={`${id}-${i}`} type="button" tabIndex={-1} className={`sg${i === at ? ' on' : ''}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
              <div className="av small" style={avatarHue(p.address, p.name)}>{initials(p.name, p.address)}</div>
              <div><b>{p.name || p.address}</b>{p.name && <span>{p.address}</span>}</div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** One person in the field: their name (or the address, when Post does not know it), and the x that takes them out. What is no address is marked as wrong. */
function Tag({ r, name, text, marked, onEdit, onRemove }: { r: Recipient; name: string; text: string; marked: boolean; onEdit?: () => void; onRemove?: () => void }) {
  const stay = (e: React.MouseEvent) => e.preventDefault(); // the field keeps the keyboard
  return (
    <span className={`rc${r.address ? '' : ' lost'}${marked ? ' marked' : ''}${onRemove ? '' : ' fixed'}`}>
      <button type="button" className="rc-n" tabIndex={-1} disabled={!onEdit} title={r.address || undefined} aria-label={r.address ? `${name ? `${name}, ` : ''}${r.address}${onEdit ? '. Edit' : ''}` : `${r.raw} is not an address. Edit`} onMouseDown={stay} onClick={onEdit}>
        {r.address ? <span className="av" style={avatarHue(r.address, name)} aria-hidden="true">{initials(name, r.address)}</span> : <Icon n="warn" size={16} />}<span className="rc-t">{text}</span>
      </button>
      {onRemove && <button type="button" className="rc-x" tabIndex={-1} aria-label={`Remove ${text}`} onMouseDown={stay} onClick={onRemove}><Icon n="x" size={14} /></button>}
    </span>
  );
}
