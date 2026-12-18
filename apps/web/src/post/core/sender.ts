import { deLeet } from './links.ts';
import { orgDomain } from './classify.ts';

// Who a message says it is from, and whether that holds up. Warnings are hints, never verdicts: nothing is hidden or moved because of them.

export interface SenderNote { id: 'spoof' | 'brand' | 'lookalike' | 'first'; /** 'warn' for something that looks like pretending, 'info' for something worth knowing. */ level: 'warn' | 'info'; text: string }

/** Names that are pretended most, and the names their real addresses carry. */
const BRANDS: Record<string, string[]> = {
  paypal: ['paypal'], apple: ['apple', 'icloud', 'me'], microsoft: ['microsoft', 'outlook', 'live', 'office', 'office365', 'microsoftonline', 'msn', 'hotmail'], google: ['google', 'gmail', 'googlemail', 'youtube', 'withgoogle'],
  amazon: ['amazon', 'amazonaws', 'amazonses'], netflix: ['netflix'], facebook: ['facebook', 'facebookmail', 'meta', 'fb'], instagram: ['instagram', 'facebookmail', 'meta'], linkedin: ['linkedin'],
  dhl: ['dhl'], fedex: ['fedex'], posten: ['posten', 'bring'], bring: ['bring', 'posten'], dnb: ['dnb'], vipps: ['vipps', 'mobilepay'], bankid: ['bankid', 'bankidnorge'], nets: ['nets', 'nexigroup'], nordea: ['nordea'],
  skatteetaten: ['skatteetaten'], nav: ['nav'], telenor: ['telenor'], telia: ['telia'], altibox: ['altibox'], klarna: ['klarna'], visa: ['visa'], mastercard: ['mastercard'], spotify: ['spotify'], dropbox: ['dropbox'], docusign: ['docusign'],
};

/** Names that are not written with just a capital at the start. */
const WRITTEN: Record<string, string> = { paypal: 'PayPal', dnb: 'DNB', nav: 'NAV', dhl: 'DHL', fedex: 'FedEx', bankid: 'BankID', linkedin: 'LinkedIn', docusign: 'DocuSign', sparebank1: 'SpareBank 1', icloud: 'iCloud', mastercard: 'Mastercard' };
const written = (b: string) => WRITTEN[b] ?? `${b[0].toUpperCase()}${b.slice(1)}`;

const DOMAINISH = /(?:^|[\s<(["'])((?:[a-z0-9-]+\.)+[a-z]{2,})(?=$|[\s>)\]"',;:/])/i;

/**
 * What is worth knowing about the sender of a message. `known`: addresses you have written to. `earlier`: whether Post holds other mail from the
 * same address. Mail you wrote yourself is not looked at.
 */
export function senderNotes(m: { fromName: string; fromAddress: string }, o: { known?: ReadonlySet<string>; earlier?: boolean; mine?: boolean } = {}): SenderNote[] {
  if (o.mine) return [];
  const addr = (m.fromAddress ?? '').trim().toLowerCase();
  const name = (m.fromName ?? '').trim();
  const domain = addr.split('@')[1] ?? '';
  if (!domain) return [];
  const org = orgDomain(domain);
  const label = org.split('.')[0];
  const notes: SenderNote[] = [];

  // 1. A name that is itself an address or a web address, and not the one it is sent from: "support@paypal.com" <x@evil.ru>
  const said = name.includes('@') ? name.split(/[\s<>()"']+/).find((t) => t.includes('@'))?.split('@')[1] : DOMAINISH.exec(name)?.[1];
  if (said && orgDomain(said.toLowerCase()) !== org) notes.push({ id: 'spoof', level: 'warn', text: `The name says ${said.toLowerCase()}, but the mail was sent from ${domain}.` });

  // 2. A look-alike of a name people trust: paypa1.com, rnicrosoft.com
  const imitated = Object.keys(BRANDS).find((b) => deLeet(label) === b && label !== b);
  if (imitated || domain.split('.').some((l) => l.startsWith('xn--'))) notes.push({ id: 'lookalike', level: 'warn', text: imitated ? `${domain} imitates ${written(imitated)}: it is not their address.` : `${domain} is written with look-alike letters that can pass for another name.` });
  else if (!notes.length) {
    // 3. A name that claims to be a well-known company, sent from an address that is not theirs
    const first = name.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
    const claimed = Object.keys(BRANDS).find((b) => first.includes(b));
    if (claimed && !BRANDS[claimed].includes(label) && !/\bvia\b/i.test(name)) notes.push({ id: 'brand', level: 'warn', text: `The name says ${written(claimed)}, but the address is ${domain}.` });
  }

  // 4. Someone Post has not seen before
  if (!notes.length && !o.earlier && !(o.known?.has(addr))) notes.push({ id: 'first', level: 'info', text: 'First message from this sender that Post has seen.' });
  return notes;
}
