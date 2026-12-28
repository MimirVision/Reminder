// Who to write to: the people in a To field, and the ones suggested while a name is typed, found by any part of their name or address. Pure, so it is tested in Node.

export interface Person { address: string; name: string }

// No "@" inside the parts and a length limit on each, so that a long pasted text (or "a@a@a@..." ) is read in one quick pass instead of freezing the page.
const ADDRESS = '[^\\s,;<>()"@]{1,64}@[^\\s,;<>()"@]{1,255}\\.[^\\s,;<>()"@.]{1,63}';
const ANY = new RegExp(ADDRESS, 'g'), ONE = new RegExp(ADDRESS);

/** Every address in a field (or in any text), each once, in small letters: exactly who the message goes to. */
export const addresses = (s: string): string[] => [...new Set((s.match(ANY) ?? []).map((x) => x.toLowerCase()))];

/** Whether a text is one whole address and nothing else (with a name in front of it, `Maja <maja@x.no>`, too). */
export const isWhole = (s: string): boolean => {
  const t = s.trim().replace(/\.+$/, ''), open = t.indexOf('<');
  const a = open < 0 ? t : /^<([^<>]*)>$/.exec(t.slice(open))?.[1].trim();
  return !!a && ONE.exec(a)?.[0] === a;
};

/** One person in a field: as it was written, the address in it ('' when there is none, so it can be shown as not right) and the name that stood with it. */
export interface Recipient { raw: string; address: string; name: string }

/**
 * A To field taken apart: the people who are in it, and what is still being typed at the end. A comma, a semicolon or a new line ends a person, and so
 * does a space after an address ("maja@x.no ola"); a comma inside quotes does not ("Berg, Maja" <maja@x.no>).
 */
export function recipients(value: string): { list: Recipient[]; rest: string } {
  const list: Recipient[] = [];
  const add = (part: string) => {
    const raw = part.trim();
    if (!raw) return;
    const address = (ONE.exec(raw)?.[0] ?? '').toLowerCase(), open = raw.indexOf('<');
    list.push({ raw, address, name: open > 0 ? raw.slice(0, open).replace(/"/g, '').trim() : '' });
  };
  const lastQuote = value.lastIndexOf('"');
  let from = 0, at = false, quoted = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '"' && (quoted || i < lastQuote)) quoted = !quoted;
    else if (quoted) continue;
    else if (ch === '@') at = true;
    else if (ch === ',' || ch === ';' || ch === '\n' || (at && /\s/.test(ch))) { add(value.slice(from, i)); from = i + 1; at = false; }
  }
  return { list, rest: value.slice(from).trimStart() };
}

/** The field with these people in it and this text being typed after them: what `recipients` takes apart again. */
export const joined = (people: readonly string[], rest = ''): string => people.map((p) => `${p}, `).join('') + rest;

const fold = (s: string) => s.toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ROBOT = /^(?:no|not|do-?not|ikke)[-_.]?(?:reply|svar)|^(?:noreply|donotreply|mailer-daemon|bounce)/i;

/** How well a person fits what was typed: every word has to be found; the start of a word in the name counts more than the start of the address, and that more than somewhere inside. 0: does not fit. */
function fit(p: { words: string; address: string }, typed: string[]): number {
  let score = 0;
  for (const t of typed) {
    if (p.words.startsWith(t)) score += 5;
    else if (p.words.includes(` ${t}`)) score += 4;
    else if (p.address.startsWith(t)) score += 3;
    else if (t.length > 1 && (p.words.includes(t) || p.address.includes(t))) score += 1;
    else return 0;
  }
  return score;
}

/**
 * The people that fit what is typed, best first, at most `max`. `lists` come in the order they matter (people you write to, newest first, then the ones who wrote to
 * you): of two that fit equally well the earlier one wins. Somebody who is already in the message, and addresses nobody reads, are left out.
 */
export function suggestPeople(text: string, lists: readonly (readonly Person[])[], taken: ReadonlySet<string> = new Set(), max = 6): Person[] {
  const typed = fold(text).split(/[\s."'<>()]+/).filter(Boolean).slice(0, 6);
  if (!typed.length) return [];
  const seen = new Map<string, Person>();
  for (const list of lists) for (const p of list) {
    const address = p.address.trim().toLowerCase();
    if (!address.includes('@') || taken.has(address) || ROBOT.test(address)) continue;
    const name = p.name.trim(), real = name && name.toLowerCase() !== address ? name : '';
    const have = seen.get(address);
    if (!have) seen.set(address, { address, name: real });
    else if (!have.name && real) have.name = real; // known by address only until now
  }
  const found: { p: Person; score: number; n: number }[] = [];
  let n = 0;
  for (const p of seen.values()) { const score = fit({ words: fold(p.name).replace(/[."'(),-]+/g, ' ').trim(), address: fold(p.address) }, typed); if (score) found.push({ p, score, n }); n++; }
  return found.sort((a, b) => b.score - a.score || a.n - b.n).slice(0, max).map((x) => x.p);
}
