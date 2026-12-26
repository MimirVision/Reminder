// Who to write to: the people suggested while an address is typed, found by any part of their name or address. Pure, so it is tested in Node.

export interface Person { address: string; name: string }

/**
 * What is being typed at the end of a To field that may already hold people: the text after the last comma or semicolon, or after a whole address and
 * a space. `before` is everything that stays when a suggestion is picked. ("maja@x.no, ola han": before "maja@x.no, ", typed "ola han".)
 */
export function typing(value: string): { before: string; typed: string } {
  let from = Math.max(value.lastIndexOf(','), value.lastIndexOf(';')) + 1;
  // an address and a space also ends one person ("maja@x.no ola")
  const rest = value.slice(from), at = rest.lastIndexOf('@');
  if (at >= 0) { const gap = rest.slice(at).search(/\s/); if (gap > 0) from += at + gap + 1; }
  const tail = value.slice(from), lead = tail.length - tail.trimStart().length;
  return { before: value.slice(0, from + lead), typed: tail.trim() };
}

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
