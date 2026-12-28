import { recipients } from './people.ts';

// A last look at a message before it goes: the three slips people make most and cannot take back. Pure, so it is tested in Node.
//   - the text talks about an attachment, and nothing is attached ("see the attached report")
//   - there is no subject
//   - an address in To, Cc or Bcc is cut off or misspelt, or there is only a name, and it would be left out (or sent to a stranger)
// Nothing here stops a message: the screen asks, and "Send anyway" always works.

export interface SendIssue {
  id: 'attachment' | 'subject' | 'address';
  /** The short line shown (what is wrong). */
  title: string;
  /** What it means, in a few words. */
  detail: string;
}

export interface PrecheckInput {
  mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
  subject: string;
  body: string;
  to: string;
  cc?: string;
  bcc?: string;
  /** Files being sent, and files already on the draft at Outlook. */
  files: number;
  kept?: number;
}

const B = '(?<![\\p{L}\\p{N}])';
const A = '(?![\\p{L}\\p{N}])';
// Words that say something is attached, in Norwegian and English.
const ATTACH = new RegExp(`${B}(?:vedlagt(?:e)?|vedlegg(?:et|ene)?|legger ved|lagt ved|ligger ved|hengt ved|sender (?:deg )?(?:med )?vedlagt|attach(?:ed|ment|ments|ing)?|enclosed|enclosure|enclosing)${A}`, 'giu');
// "no attachment", "uten vedlegg": the same word, said to mean the opposite.
const NEGATED = /(?:ingen|uten|no|without|any|not|ikke|ikke noe|n['’]t)\s*$/i;

/** The words of your own text that mention an attachment (a quoted line, starting with ">", is someone else's). */
export function mentionsAttachment(body: string): boolean {
  const own = body.split(/\r?\n/).filter((l) => !/^\s*>/.test(l)).join('\n');
  for (const m of own.matchAll(ATTACH)) {
    const before = own.slice(Math.max(0, m.index - 16), m.index);
    if (!NEGATED.test(before)) return true;
  }
  return false;
}

// What a whole address looks like (the one place that must not be too strict: a name with an accent or a plus tag is an address).
const WHOLE = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,255}\.[^\s@<>()",;:]{2,63}$/;

/** The pieces of a To/Cc/Bcc field that try to be an address (they have an "@") but are not a whole one. A name without an "@" is only a name. */
export function brokenAddresses(field: string): string[] {
  const out: string[] = [];
  for (const raw of field.split(/[\s,;]+/)) {
    const t = raw.replace(/^[<"'(]+|[>"')]+$/g, '');
    if (t.includes('@') && !WHOLE.test(t) && !out.includes(t)) out.push(t);
  }
  return out;
}

/** Names that were typed but never became an address ("Ola", with nobody picked from the list): nothing would be sent to them. */
export function onlyNames(field: string): string[] {
  const { list, rest } = recipients(field);
  return [...list.filter((r) => !r.address).map((r) => r.raw), rest.trim()].filter((x) => x && !x.includes('@'));
}

// The domains people mistype most, and what they meant.
const DOMAIN_FIXES: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gamil.com': 'gmail.com', 'gmil.com': 'gmail.com', 'gmaill.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmil.com': 'hotmail.com', 'homail.com': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outloook.com': 'outlook.com', 'outlook.con': 'outlook.com', 'outook.com': 'outlook.com', 'outlool.com': 'outlook.com', 'otlook.com': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com', 'iclould.com': 'icloud.com', 'live.con': 'live.com',
};

/** Addresses whose domain is a likely slip for a well-known one: [address as typed, what the domain was probably meant to be]. */
export function likelyTypos(field: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of field.split(/[\s,;]+/)) {
    const t = raw.replace(/^[<"'(]+|[>"')]+$/g, '').toLowerCase();
    const at = t.lastIndexOf('@');
    if (at < 1 || !WHOLE.test(t)) continue;
    const fix = DOMAIN_FIXES[t.slice(at + 1)];
    if (fix && !out.some(([a]) => a === t)) out.push([t, fix]);
  }
  return out;
}

export function checkBeforeSend(o: PrecheckInput): SendIssue[] {
  const issues: SendIssue[] = [];
  const fields = [o.to, o.cc ?? '', o.bcc ?? ''].join(' ');
  const broken = brokenAddresses(fields);
  if (broken.length) {
    issues.push({ id: 'address', title: broken.length === 1 ? `“${broken[0]}” does not look like a whole address` : `${broken.length} addresses do not look whole: ${broken.slice(0, 3).map((b) => `“${b}”`).join(', ')}`, detail: 'It would be left out, and the message goes to the others only.' });
  }
  const names = [o.to, o.cc ?? '', o.bcc ?? ''].flatMap(onlyNames);
  if (names.length) issues.push({ id: 'address', title: `There is no address for ${names.length > 2 ? `${names.length} people` : names.map((n) => `“${n}”`).join(' and ')}`, detail: 'They would be left out, and the message goes to the others only.' });
  for (const [addr, fix] of likelyTypos(fields).slice(0, 2)) {
    issues.push({ id: 'address', title: `${addr}: did you mean @${fix}?`, detail: 'A message to a mistyped address goes to someone else, or nowhere.' });
  }
  if (!o.subject.trim() && o.mode !== 'reply' && o.mode !== 'replyAll') issues.push({ id: 'subject', title: 'There is no subject', detail: 'The person will see “(no subject)”.' });
  if (o.mode !== 'forward' && o.files === 0 && (o.kept ?? 0) === 0 && mentionsAttachment(o.body)) issues.push({ id: 'attachment', title: 'The text mentions an attachment, but nothing is attached', detail: 'Go back and tap Attach to add the file.' });
  return issues;
}
