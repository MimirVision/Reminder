import { claimedBrand, imitated, isTheirs, labelOf, written } from './brands.ts';
import { isFreemail, orgDomain } from './classify.ts';
import { foreignLetters, readable } from './idn.ts';

// Who a message says it is from, and whether that holds up. Warnings are hints, never verdicts: nothing is hidden or moved because of them.

export interface SenderNote { id: 'spoof' | 'brand' | 'lookalike' | 'first'; /** 'warn' for something that looks like pretending, 'info' for something worth knowing. */ level: 'warn' | 'info'; text: string }

export interface SenderContext {
  /** Addresses you have written to. */
  known?: ReadonlySet<string>;
  /** Outlook has been asked, and holds nothing earlier from this address in any folder. (Not asked, or no answer: leave it out. A note that is wrong is worse than none.) */
  first?: boolean;
  /** Mail you wrote yourself is not looked at. */
  mine?: boolean;
  /** Your own address in this mailbox: mail from your own company is not compared with famous names. */
  me?: string;
  /** Senders you have said are fine (lower case). */
  fine?: readonly string[];
}

// Endings of web addresses people meet. "J.K.Rowling" and "Dr.med Hansen" have dots in them too, and are names.
const ENDING = /\.(com|net|org|info|biz|no|se|dk|fi|is|de|at|ch|uk|ie|nl|be|lu|fr|es|pt|it|pl|cz|ee|lv|lt|gr|ro|hu|bg|ru|ua|tr|us|ca|au|nz|in|cn|jp|kr|br|za|eu|io|ai|co|me|tv|nu|cc|ws|app|dev|shop|store|online|site|website|email|cloud|tech|xyz|club|top|live|pro|bank|gov|edu)$/;
const DOMAIN = /(?:^|[\s<(["'])((?:[a-z0-9-]+\.)+[a-z]{2,})(?=$|[\s>)\]"',;:/])/i;

/** The web address a sender's name says it has: "support@paypal.com", "www.dnb.no". Null when the name has none in it. */
function saidDomain(name: string): string | null {
  const said = (name.includes('@') ? name.split(/[\s<>()"',;]+/).find((t) => /.@./.test(t))?.split('@')[1] : DOMAIN.exec(name)?.[1])?.toLowerCase();
  return said && ENDING.test(said) ? said : null;
}

/** What is worth knowing about the sender of a message. */
export function senderNotes(m: { fromName: string; fromAddress: string }, o: SenderContext = {}): SenderNote[] {
  const addr = (m.fromAddress ?? '').trim().toLowerCase();
  const domain = addr.split('@')[1] ?? '';
  if (o.mine || !domain || o.fine?.includes(addr)) return [];
  const name = (m.fromName ?? '').trim();
  const org = orgDomain(domain), label = labelOf(domain);
  const known = !!o.known?.has(addr);
  // Your own company's mail (a colleague called Nav, Outlook's own "could not be delivered" messages, which come from your address with the name Microsoft Outlook).
  const ours = !!o.me && !isFreemail(domain) && orgDomain(o.me) === org;
  const warn = (id: SenderNote['id'], text: string): SenderNote[] => [{ id, level: 'warn', text }];

  // 1. A look-alike of a name people trust: paypa1.com, rnicrosoft.com, or letters of another alphabet
  const like = imitated(domain);
  if (like) return warn('lookalike', `${readable(domain)} imitates ${written(like)}: it is not their address.`);
  if (foreignLetters(domain)) return warn('lookalike', `${domain} is written with letters of another alphabet that can pass for ordinary ones.`);

  // 2. A name that is itself an address, and not the one it is sent from: "support@paypal.com" <x@evil.ru>. The same name with another ending (shop.no, shop.com) is the same company.
  const said = saidDomain(name);
  if (said && orgDomain(said) !== org && labelOf(said) !== label && !isTheirs(labelOf(said), label) && !ours) return warn('spoof', `The name says ${said}, but the mail was sent from ${domain}.`);

  // 3. A name that says it is a well-known company, sent from an address that is not theirs (and not from somebody you write with)
  const claimed = known || ours ? null : claimedBrand(name);
  if (claimed && !isTheirs(claimed, label)) return warn('brand', `The name says ${written(claimed)}, but the address is ${domain}.`);

  // 4. Nobody at this address has written before
  return o.first && !known ? [{ id: 'first', level: 'info', text: 'This is the first mail from this address.' }] : [];
}
