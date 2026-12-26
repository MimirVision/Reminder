import { orgDomain } from './classify.ts';
import { plainLetters, readable } from './idn.ts';

// The names that are pretended most in mail (banks, payments, parcels, the big accounts), and how to tell a real address of theirs from one that
// only borrows the name. Used for links and for senders. A warning that is wrong is worse than none, so where it cannot be told, nothing is said.

interface Brand {
  /** How it writes itself, when that is more than a capital at the start. */
  write?: string;
  /** Other names its real addresses carry. */
  own?: string[];
  /** Also an ordinary word or somebody's name (Visa, Nav, Bring): only a sender whose whole name is the company counts as saying it is them. */
  word?: boolean;
  /** Looked for in links only: as a sender's name it means too many things. */
  link?: boolean;
}

const BRANDS: Record<string, Brand> = {
  paypal: { write: 'PayPal', own: ['paypal-communication'] },
  apple: { own: ['icloud', 'me', 'mac', 'itunes'], word: true },
  icloud: { write: 'iCloud', own: ['apple', 'me', 'mac'], link: true },
  microsoft: { own: ['microsoft365', 'outlook', 'live', 'office', 'office365', 'msn', 'hotmail', 'skype', 'xbox', 'sharepoint', 'sharepointonline', 'onedrive', 'azure', 'windows'] },
  outlook: { own: ['microsoft', 'live', 'office', 'office365', 'hotmail', 'msn'], link: true },
  office365: { write: 'Office 365', own: ['microsoft', 'microsoft365', 'office', 'outlook'], link: true },
  google: { own: ['gmail', 'googlemail', 'youtube', 'withgoogle', 'goo'] },
  gmail: { write: 'Gmail', own: ['google', 'googlemail'], link: true },
  amazon: { own: ['amazonaws', 'amazonses', 'amzn', 'primevideo', 'audible'] },
  netflix: {},
  facebook: { own: ['facebookmail', 'meta', 'metamail', 'fb', 'instagram', 'messenger'] },
  instagram: { own: ['facebook', 'facebookmail', 'meta', 'metamail'] },
  linkedin: { write: 'LinkedIn', own: ['lnkd'] },
  dhl: { write: 'DHL', own: ['dpdhl', 'deutschepost'] },
  fedex: { write: 'FedEx' },
  posten: { own: ['bring', 'mybring', 'postnord'], word: true },
  bring: { own: ['posten', 'mybring'], word: true },
  dnb: { write: 'DNB' },
  vipps: { own: ['vippsmobilepay', 'mobilepay'] },
  bankid: { write: 'BankID' },
  nets: { own: ['nexigroup', 'nexi', 'netseasy'], word: true },
  nordea: {},
  sparebank1: { write: 'SpareBank 1', own: ['smn', 'snn'], link: true },
  skatteetaten: {},
  nav: { write: 'NAV', word: true },
  telenor: {}, telia: {}, altibox: {}, klarna: {},
  visa: { word: true },
  mastercard: {}, spotify: {}, dropbox: {},
  docusign: { write: 'DocuSign' },
};
const NAMES = Object.keys(BRANDS);

export const written = (brand: string): string => BRANDS[brand]?.write ?? `${brand[0].toUpperCase()}${brand.slice(1)}`;
/** The part of an address that is a name: "paypal" for "www.paypal.co.uk". */
export const labelOf = (host: string): string => orgDomain(host).split('.')[0];
export const isBrand = (label: string): boolean => Object.hasOwn(BRANDS, label);

// What is put after a borrowed name to make it sound right: paypal-secure, dnbkonto, vippsbetaling.
const BAIT = /-|\d|secur|sikker|trygg|login|logg|signin|verif|bekreft|confirm|konto|account|kunde|betal|pay|support|service|help|hjelp|updat|oppdat|alert|varsel|faktura|invoice|billing|refund|refusjon|gift|gave|premie|prize|bonus|free|gratis|track|spor|pakke|parcel|lever|deliver|kode|code|bankid|online/;

/**
 * Whether an address with this name is the company's own: its name, one of its other names, or its name with an ordinary word after it (dnbeiendom,
 * microsoftrewards). A name with bait after it (paypal-secure, dnbkonto) is not, and a company that is also an ordinary word must match exactly.
 */
export function isTheirs(brand: string, label: string): boolean {
  const b = BRANDS[brand];
  if (!b) return false;
  if (label === brand || b.own?.includes(label)) return true;
  return !b.word && label.startsWith(brand) && !BAIT.test(label.slice(brand.length));
}

/** "paypa1", "g00gle", "rnicrosoft": the letters people swap for ones that look the same. */
export function deLeet(label: string): string {
  return label.toLowerCase().replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/5/g, 's').replace(/\$/g, 's');
}

/** The company this address is made to look like (paypa1.com, rnicrosoft.com, páypal.com), or null. */
export function imitated(host: string): string | null {
  const label = labelOf(readable(host));
  const flat = plainLetters(label);
  return NAMES.find((b) => label !== b && (flat === b || deLeet(flat) === b)) ?? null;
}

// Words a company puts around its own name in the sender's name. With anything else beside it, "Visa" or "Nav" is a word or a person.
const AROUND = /^(norge|norway|sverige|sweden|danmark|denmark|finland|norden|nordic|europe|europa|as|asa|ab|aps|inc|ltd|llc|gmbh|group|gruppen|support|kundeservice|kundesenter|customer|care|service|services|security|sikkerhet|team|teamet|id|pay|card|kort|konto|account|store|music|post|com|no|online|bank|varsel|varsling|sporing|tracking|pakke|pakker|package|parcel|levering|delivery|express|ikke|svar|do|not|noreply|reply|notification|notifications|info|informasjon|the|your|my|din|min)$/;

/** The company a sender's name says it is ("DNB kundeservice", "PayPal"), or null. "Ola via Google Docs", "Nav Hansen" and "Visa Application Centre" do not say that. */
export function claimedBrand(name: string): string | null {
  if (/\bvia\b/i.test(name)) return null;
  const words = name.toLowerCase().slice(0, 200).replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const said = (b: string) => words.includes(b) || words.some((w, i) => i > 0 && words[i - 1] + w === b); // "Pay Pal", "Bank ID"
  return NAMES.find((b) => !BRANDS[b].link && said(b) && (!BRANDS[b].word || words.every((w) => w === b || isBrand(w) || AROUND.test(w)))) ?? null;
}
