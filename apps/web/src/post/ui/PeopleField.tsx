import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { initials } from '../core/format.ts';
import { suggestPeople, typing, type Person } from '../core/people.ts';
import { avatarHue } from './ui.tsx';

/**
 * A field for the people a message goes to. While a name or an address is typed it suggests who it could be, right under the field: a tap picks one,
 * and so do Enter and Tab (the arrow keys choose another, Escape puts the list away).
 */
export function PeopleField({ label, value, onChange, lists, taken, placeholder, autoFocus, children }: {
  label: string; value: string; onChange: (v: string) => void; lists: readonly (readonly Person[])[]; taken: ReadonlySet<string>; placeholder?: string; autoFocus?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [shut, setShut] = useState(false);   // Escape: no list until something else is typed
  const [at, setAt] = useState(0);
  const { typed } = typing(value);
  const found = useMemo(() => (focused && !shut && typed && !/@[^\s@]+\.[^\s@.]{2,}$/.test(typed) ? suggestPeople(typed, lists, taken) : []), [focused, shut, typed, lists, taken]);
  useEffect(() => { setAt(0); setShut(false); }, [typed]);
  const pick = (p: Person) => {
    const next = `${typing(value).before}${p.address}, `;
    onChange(next);
    // The end of the line is where the next name goes: a line longer than the field is moved along to show it.
    setTimeout(() => { const el = input.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); el.scrollLeft = el.scrollWidth; } }, 0);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    if (!found.length) {
      if (e.key !== 'Enter') return;
      e.preventDefault(); // on to the next field, like the "next" key of the phone says
      const all = [...(input.current?.closest('.letter')?.querySelectorAll<HTMLElement>('input:not([type="file"]), textarea') ?? [])];
      all[all.indexOf(input.current!) + 1]?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length); }
    else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); pick(found[Math.min(at, found.length - 1)]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setShut(true); }
  };
  const open = found.length > 0;
  return (
    <>
      <div className="f">
        <span className="k">{label}</span>
        <input ref={input} aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? id : undefined} aria-activedescendant={open ? `${id}-${Math.min(at, found.length - 1)}` : undefined}
          inputMode="email" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="next" autoFocus={autoFocus} placeholder={placeholder}
          value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(input.current === document.activeElement), 150)} />
        {children}
      </div>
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
