// The documentation for one client's year-end: what the client has to send, and what you have to have in place
// yourself, per area of the balance sheet, ticked off as it comes in. A list starts from a standard list (from the
// client's profile), from last year's list, or from a list you paste in: from Tripletex's assistant, an email or a
// spreadsheet. It is stored with the client's season (ledger_year_ends.data), so it needs no database change.
import { addDays, diffDays, isISODate, type ISODate } from './dates';
import type { ClientDocument } from './types';
import type { YearEndProfile } from './yearEnd';

/** Who provides it: the client sends it, or you have it in place yourself (Tripletex, Altinn, your own reconciliation). */
export type DocFrom = 'client' | 'me';

export interface DocItem {
  id: string;
  text: string;
  /** An account ("1920"), a range ("1500–1599") or a class ("27xx"), when it belongs to one. */
  account: string | null;
  /** The area it belongs to ("Bank og kontanter"), or a heading from a pasted list. */
  group: string;
  from: DocFrom;
  /** Received from the client, or in place. */
  done: boolean;
  /** Doesn't apply this year. */
  na: boolean;
  /** When the client was first asked for it. */
  requestedOn: ISODate | null;
  /** The last reminder. */
  remindedOn: ISODate | null;
  doneOn: ISODate | null;
  note: string;
  /** A standard item's key, so next year's list can be told from it. */
  key?: string;
}

export const MAX_DOCS = 200;
export const LIMITS = { text: 300, account: 20, group: 60, note: 1000 } as const;

/** The areas, in balance-sheet order. Headings from a pasted list come after them, before Annet. */
export const DOC_GROUPS = [
  'Bank og kontanter', 'Kundefordringer', 'Varelager og prosjekter', 'Anleggsmidler', 'Forskudd og periodiseringer',
  'Leverandørgjeld', 'Lån og finansiering', 'Lønn og A-melding', 'Merverdiavgift', 'Skatt', 'Egenkapital og selskap',
  'Privat bruk', 'Annet',
] as const;
export const OTHER_GROUP = 'Annet';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const dateOrNull = (v: unknown) => (isISODate(v) ? v : null);

/** Reads a stored list defensively: anything malformed is dropped or gets its default. */
export function readDocs(raw: unknown): DocItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((v): DocItem[] => {
    if (!v || typeof v !== 'object') return [];
    const r = v as Record<string, unknown>;
    const id = str(r.id, 64), text = str(r.text, LIMITS.text);
    if (!id || !text || seen.has(id)) return [];
    seen.add(id);
    const done = r.done === true;
    return [{
      id, text, account: str(r.account, LIMITS.account) || null, group: str(r.group, LIMITS.group) || OTHER_GROUP,
      from: r.from === 'me' ? 'me' : 'client', done, na: r.na === true && !done,
      requestedOn: dateOrNull(r.requestedOn), remindedOn: dateOrNull(r.remindedOn), doneOn: done ? dateOrNull(r.doneOn) : null,
      note: str(r.note, LIMITS.note), ...(typeof r.key === 'string' && r.key ? { key: r.key.slice(0, 40) } : {}),
    }];
  }).slice(0, MAX_DOCS);
}

// ── Areas ───────────────────────────────────────────────────────────────────────

const GROUP_HINTS: [RegExp, (typeof DOC_GROUPS)[number]][] = [
  [/bank|kontoutskrift|kontant|kasse|saldobekreft/i, 'Bank og kontanter'],
  [/kunde(?!n\b)|kundefordring|kundereskontro|fordring|tap på/i, 'Kundefordringer'],
  [/vare(telling|lager)|lager|ukurans|arbeid i gang|ufakturert|prosjekt/i, 'Varelager og prosjekter'],
  [/driftsmidl|anlegg|avskriv|maskin|inventar|eiendom/i, 'Anleggsmidler'],
  [/forskuddsbetal|periodiser|påløpt|forskudd/i, 'Forskudd og periodiseringer'],
  [/leverandør/i, 'Leverandørgjeld'],
  [/lån|kreditt|leasing|finansier|gjeldsbrev/i, 'Lån og finansiering'],
  [/lønn|a-melding|a07|feriepeng|arbeidsgiveravgift|forskuddstrekk|skattetrekk|pensjon|\botp\b|refusjon/i, 'Lønn og A-melding'],
  [/\bmva\b|merverdi|meromsetning/i, 'Merverdiavgift'],
  [/skattekonto|forskuddsskatt|restskatt|skattemelding|betalbar skatt/i, 'Skatt'],
  [/aksjon|aksjekapital|utbytte|generalforsamling|årsmøte|styre|protokoll|egenkapital/i, 'Egenkapital og selskap'],
  [/privat|kjørebok|\bbil\b|hjemmekontor/i, 'Privat bruk'],
];

/** The area a document most likely belongs to, from its text and account. */
export function guessGroup(text: string, account?: string | null): string {
  const hit = GROUP_HINTS.find(([re]) => re.test(text));
  if (hit) return hit[1];
  const n = account?.match(/^(\d{2})/)?.[1];
  if (n) {
    const c = Number(n);
    if (c >= 10 && c <= 13) return 'Anleggsmidler';
    if (c === 14) return 'Varelager og prosjekter';
    if (c === 15) return 'Kundefordringer';
    if (c >= 16 && c <= 17) return 'Forskudd og periodiseringer';
    if (c === 19) return 'Bank og kontanter';
    if (c >= 20 && c <= 21) return 'Egenkapital og selskap';
    if (c >= 22 && c <= 23) return 'Lån og finansiering';
    if (c === 24) return 'Leverandørgjeld';
    if (c === 25) return 'Skatt';
    if (c === 26) return 'Lønn og A-melding';
    if (c === 27) return 'Merverdiavgift';
    if (c >= 28 && c <= 29) return 'Forskudd og periodiseringer';
  }
  return OTHER_GROUP;
}

function groupRank(g: string, firstSeen: Map<string, number>): number {
  if (g === OTHER_GROUP) return 10_000;
  const i = (DOC_GROUPS as readonly string[]).indexOf(g);
  return i >= 0 ? i : 100 + (firstSeen.get(g) ?? 0);
}

/** The items by area, in balance-sheet order; within an area, by account and then as they were added. */
export function groupDocs<T extends Pick<DocItem, 'group' | 'account'>>(items: T[]): { group: string; items: T[] }[] {
  const firstSeen = new Map<string, number>();
  for (const d of items) if (!firstSeen.has(d.group)) firstSeen.set(d.group, firstSeen.size);
  const by = new Map<string, T[]>();
  for (const d of items) by.set(d.group, [...(by.get(d.group) ?? []), d]);
  const acct = (d: T) => d.account?.match(/\d{2,4}/)?.[0].padEnd(4, '0') ?? '9999';
  return [...by].sort((a, b) => groupRank(a[0], firstSeen) - groupRank(b[0], firstSeen))
    .map(([group, list]) => ({ group, items: list.map((d, i) => ({ d, i })).sort((a, b) => acct(a.d).localeCompare(acct(b.d)) || a.i - b.i).map((x) => x.d) }));
}

// ── The standard list ──────────────────────────────────────────────────────────

export interface DocTemplate { key: string; text: string; account: string | null; group: string; from: DocFrom }

/** What a year-end usually needs, from the client's profile: the documentation for each area of the balance sheet. */
export function standardDocs(p: YearEndProfile, year: number): DocTemplate[] {
  const at = `per 31.12.${year}`;
  const company = p.form === 'AS' || p.form === 'SA';
  const out: DocTemplate[] = [];
  const add = (key: string, group: string, from: DocFrom, account: string | null, text: string) => out.push({ key, group, from, account, text });

  add('balance', OTHER_GROUP, 'me', null, `Saldobalanse ${at} fra regnskapssystemet`);
  add('bank', 'Bank og kontanter', 'client', '1920–1949', `Kontoutskrift eller saldobekreftelse for alle bankkontoer ${at}`);
  if (p.employees) add('bank-tax', 'Bank og kontanter', 'client', '1950', `Kontoutskrift for skattetrekkskontoen ${at}`);

  add('ar', 'Kundefordringer', 'me', '1500', `Kundereskontro (åpne poster) ${at}, avstemt mot hovedboken`);
  add('ar-loss', 'Kundefordringer', 'client', '1580', 'Vurdering av tap: kundefordringer som er tapt eller usikre');

  if (p.inventory) {
    add('stock', 'Varelager og prosjekter', 'client', '14xx', `Varetelling ${at}: signerte opptellingslister med antall og innkjøpspris`);
    add('stock-obsolete', 'Varelager og prosjekter', 'client', '14xx', 'Ukurante varer: skadde, gamle eller usalgbare varer på lager');
  }
  if (p.projects) add('wip', 'Varelager og prosjekter', 'client', '1530', `Arbeid i gang og timer som ikke er fakturert ${at}`);

  add('assets-bought', 'Anleggsmidler', 'client', '12xx', `Fakturaer for driftsmidler kjøpt i ${year}`);
  add('assets-sold', 'Anleggsmidler', 'client', '12xx', `Driftsmidler solgt, byttet inn eller kassert i ${year}`);
  add('assets-register', 'Anleggsmidler', 'me', '12xx', `Anleggsregister med avskrivninger for ${year}`);

  add('prepaid', 'Forskudd og periodiseringer', 'me', '17xx', `Forskuddsbetalte kostnader ${at} (forsikring, leie, lisenser)`);
  add('accrued', 'Forskudd og periodiseringer', 'client', '2960', `Fakturaer mottatt etter nyttår som gjelder ${year}`);

  add('ap', 'Leverandørgjeld', 'me', '2400', `Leverandørreskontro (åpne poster) ${at}, avstemt mot hovedboken`);

  add('loans', 'Lån og finansiering', 'client', '22xx', `Årsoppgaver for lån, kreditter og leasing ${at}`);
  if (company) add('owner-loans', 'Lån og finansiering', 'client', null, `Lån mellom selskapet og eiere, styre eller daglig leder ${at}`);
  add('contracts', 'Lån og finansiering', 'client', null, `Nye avtaler i ${year}: leie, leasing, lån og større kontrakter`);

  if (p.employees) {
    add('a07', 'Lønn og A-melding', 'me', null, `Lønn, forskuddstrekk og arbeidsgiveravgift avstemt mot A-meldingene for ${year}`);
    add('withholding', 'Lønn og A-melding', 'me', '2600', `Skyldig forskuddstrekk ${at}, avstemt mot skattetrekkskontoen`);
    add('aga', 'Lønn og A-melding', 'me', '2770', `Skyldig arbeidsgiveravgift ${at}, avstemt mot 6. termin`);
    add('holiday-pay', 'Lønn og A-melding', 'me', '2940', `Feriepengeliste og skyldige feriepenger ${at}`);
    add('salary-accrued', 'Lønn og A-melding', 'client', null, `Lønn, bonus og overtid for ${year} som betales ut etter nyttår`);
    add('otp', 'Lønn og A-melding', 'client', null, `Årsoppgave for pensjonsordningen (OTP) for ${year}`);
    add('nav-refund', 'Lønn og A-melding', 'me', null, 'Refusjonskrav til NAV (sykepenger, foreldrepenger) som ikke er betalt');
  }

  if (p.vat) {
    add('vat-returns', 'Merverdiavgift', 'me', '27xx', `MVA-meldingene for ${year} avstemt mot hovedboken`);
    add('vat-settlement', 'Merverdiavgift', 'me', '2740', `Oppgjørskonto for MVA ${at}, avstemt mot 6. termin`);
  }

  add('tax-account', 'Skatt', 'me', null, `Skattekontoen for ${year} fra Skatteetaten: forskuddsskatt og restskatt`);

  if (p.form === 'AS') {
    add('shareholders', 'Egenkapital og selskap', 'client', null, `Endringer i aksjonærer, aksjekapital og utbytte i ${year}`);
    add('minutes', 'Egenkapital og selskap', 'client', null, `Protokoller fra styremøter og generalforsamling i ${year}`);
  }
  if (p.form === 'SA') add('minutes', 'Egenkapital og selskap', 'client', null, `Protokoller fra styremøter og årsmøtet i ${year}`);
  if (p.form === 'ANS') add('partners', 'Egenkapital og selskap', 'client', null, `Deltakernes uttak og innskudd i ${year}, og fordelingen av resultatet`);

  if (p.form === 'ENK') {
    add('private', 'Privat bruk', 'client', null, `Private uttak og innskudd i ${year}`);
    add('private-use', 'Privat bruk', 'client', null, `Privat bruk av telefon, internett og hjemmekontor i ${year}`);
  }
  if (p.car) add('car', 'Privat bruk', 'client', null, `Kjørebok, eller opplysninger om privat bruk av bil i ${year}`);
  return out;
}

// ── Building and changing a list ───────────────────────────────────────────────

/** For telling the same document apart from a new one: case, punctuation and the year-end date don't count. */
export function docKey(text: string): string {
  return text.toLowerCase().replace(/per 31\.12\.\d{4}/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** A new id for an item. */
export const uid = () => (globalThis.crypto?.randomUUID?.() ?? `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 36);

export const newDoc = (id: string, t: Pick<DocItem, 'text' | 'account' | 'group' | 'from'> & { note?: string; key?: string }): DocItem => ({
  id, text: t.text.trim().slice(0, LIMITS.text), account: t.account?.trim().slice(0, LIMITS.account) || null,
  group: t.group.trim().slice(0, LIMITS.group) || OTHER_GROUP, from: t.from, done: false, na: false,
  requestedOn: null, remindedOn: null, doneOn: null, note: (t.note ?? '').slice(0, LIMITS.note), ...(t.key ? { key: t.key } : {}),
});

/** Adds the ones that aren't on the list yet (by key, or by text). Returns the new list and how many were added. */
export function addDocs(list: DocItem[], incoming: DocItem[]): { list: DocItem[]; added: number } {
  const keys = new Set(list.map((d) => d.key).filter(Boolean));
  const texts = new Set(list.map((d) => docKey(d.text)));
  const out = [...list];
  let added = 0;
  for (const d of incoming) {
    if (out.length >= MAX_DOCS) break;
    const k = docKey(d.text);
    if ((d.key && keys.has(d.key)) || texts.has(k)) continue;
    if (d.key) keys.add(d.key);
    texts.add(k);
    out.push(d);
    added++;
  }
  return { list: out, added };
}

/** Whether an item's account ("1920", "1500–1599", "27xx", "150x") takes in an account number. */
export function accountIn(pattern: string | null, account: string): boolean {
  if (!pattern) return false;
  const p = pattern.toLowerCase().replace(/\s/g, '');
  const range = p.match(/^(\d{4})[–-](\d{4})$/);
  if (range) return account >= range[1] && account <= range[2];
  const wild = p.match(/^(\d{2,3})x+$/);
  if (wild) return account.startsWith(wild[1]);
  return p === account;
}

const ONE_ACCOUNT = /^\d{4}$/;
const accountForm = (a: string | null) => (a ?? '').toLowerCase().replace(/\s/g, '').replace('-', '–');
/** The same account, or one account within the other's range or class ("1920" and "1920–1949"). */
function accountsMeet(a: string | null, b: string | null, exact: boolean): boolean {
  const x = accountForm(a), y = accountForm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return !exact && ((ONE_ACCOUNT.test(y) && accountIn(x, y)) || (ONE_ACCOUNT.test(x) && accountIn(y, x)));
}

/** How an incoming document stands for one on the list: the same one, or one for the same account. */
export type DocMatch = { item: DocItem; how: 'same' | 'account' };

/**
 * Pairs each incoming document with the one on the list it stands for, each used once. The same standard item or
 * wording comes first; then the same account, then an account within the other's range, provided by the same party
 * (a bank statement from the client is not your own reconciliation of the bank).
 */
export function matchDocs(list: DocItem[], incoming: Pick<DocItem, 'text' | 'account' | 'from' | 'key'>[]): (DocMatch | null)[] {
  const out: (DocMatch | null)[] = incoming.map(() => null);
  const used = new Set<string>();
  const keys = new Map(list.map((d) => [d.id, docKey(d.text)]));
  const pair = (i: number, how: DocMatch['how'], test: (d: DocItem) => boolean) => {
    if (out[i]) return;
    const item = list.find((d) => !used.has(d.id) && test(d));
    if (item) { out[i] = { item, how }; used.add(item.id); }
  };
  incoming.forEach((x, i) => {
    const k = docKey(x.text);
    pair(i, 'same', (d) => (!!x.key && d.key === x.key) || (!!k && keys.get(d.id) === k));
  });
  for (const exact of [true, false]) {
    incoming.forEach((x, i) => pair(i, 'account', (d) => d.from === x.from && accountsMeet(d.account, x.account, exact)));
  }
  return out;
}

/**
 * The list made over as the incoming one. An incoming item that stands for one on the list (`was`, its id) takes
 * over its ticks, dates, note, standard key and id, so nothing already received or asked for is lost; of the rest of
 * the list, only the ids in `keep` stay, after the new ones.
 */
export function replaceDocs(list: DocItem[], incoming: { d: DocItem; was: string | null }[], keep: ReadonlySet<string>): DocItem[] {
  const byId = new Map(list.map((d) => [d.id, d]));
  const used = new Set<string>();
  const next = incoming.map(({ d, was }): DocItem => {
    const old = was ? byId.get(was) : undefined;
    if (!old || used.has(old.id)) return d;
    used.add(old.id);
    const key = old.key ?? d.key;
    return {
      ...d, id: old.id, done: old.done, na: old.na, doneOn: old.doneOn, requestedOn: old.requestedOn, remindedOn: old.remindedOn,
      note: old.note || d.note, ...(key ? { key } : {}),
    };
  });
  return [...next, ...list.filter((d) => !used.has(d.id) && keep.has(d.id))].slice(0, MAX_DOCS);
}

/** Last year's list for this year: the same documents, years moved on, nothing ticked or asked for. Not-applicable stays. */
export function carryOver(prev: DocItem[], prevYear: number, year: number, id: () => string): DocItem[] {
  const bump = (t: string) => t.replace(new RegExp(`\\b${prevYear}\\b`, 'g'), String(year));
  return prev.map((d) => ({ ...newDoc(id(), { text: bump(d.text), account: d.account, group: d.group, from: d.from, key: d.key }), na: d.na }));
}

/**
 * The season's list for a client. Lists made before this one lived among the client's documents (the season held
 * their ids); they show here as client items, and move into the season the first time the list is changed.
 */
export function seasonDocItems(data: { docs: DocItem[]; docIds: string[] }, clientDocs: ClientDocument[] | undefined): DocItem[] {
  if (!data.docIds.length) return data.docs;
  const have = new Set(data.docs.map((d) => d.id));
  const legacy = (clientDocs ?? []).filter((d) => data.docIds.includes(d.id) && !have.has(d.id)).map((d): DocItem => ({
    id: d.id, text: d.text, account: null, group: guessGroup(d.text), from: 'client', done: d.received, na: false,
    requestedOn: d.requestedOn ?? null, remindedOn: null, doneOn: d.received ? d.receivedOn ?? null : null, note: '',
  }));
  return [...data.docs, ...legacy];
}

// ── Where a list stands ────────────────────────────────────────────────────────

export const live = (d: DocItem) => !d.na;
/** The client's part of the list (what to ask for). */
export const fromClient = (items: DocItem[]) => items.filter((d) => d.from === 'client' && !d.na);
/** The date a waiting item was last asked about. */
export const lastAsked = (d: DocItem) => (d.remindedOn && (!d.requestedOn || d.remindedOn > d.requestedOn) ? d.remindedOn : d.requestedOn);

export interface DocsSummary {
  total: number; done: number; open: number; na: number;
  client: { total: number; done: number; requested: number; notAsked: number };
  mine: { total: number; done: number };
  /** Days since the longest-waiting item was first asked for. */
  waitingDays: number | null;
  /** Days since anything still missing was last asked about (for a reminder). */
  sinceAsked: number | null;
}

export function docsSummary(items: DocItem[], today: ISODate): DocsSummary {
  const l = items.filter(live);
  const c = l.filter((d) => d.from === 'client');
  const m = l.filter((d) => d.from === 'me');
  const waiting = c.filter((d) => !d.done && d.requestedOn);
  const days = (xs: (ISODate | null)[]) => (xs.length ? Math.max(...xs.map((x) => diffDays(today, x!))) : null);
  return {
    total: l.length, done: l.filter((d) => d.done).length, open: l.filter((d) => !d.done).length, na: items.length - l.length,
    client: { total: c.length, done: c.filter((d) => d.done).length, requested: c.filter((d) => d.requestedOn).length, notAsked: c.filter((d) => !d.done && !d.requestedOn).length },
    mine: { total: m.length, done: m.filter((d) => d.done).length },
    waitingDays: days(waiting.map((d) => d.requestedOn)),
    sinceAsked: waiting.length ? Math.min(...waiting.map((d) => diffDays(today, lastAsked(d)!))) : null,
  };
}

// ── When the documents are due ─────────────────────────────────────────────────

/** Days a client has to send the documents, unless you give another date: two weeks. */
export const DOCS_DAYS = 14;

/**
 * The deadline a request gets unless you choose another: `days` after asking. Asked before the year has ended, the
 * days count from 1 January, since the year's statements and balances only exist from then.
 */
export function defaultDocsDue(asked: ISODate, year: number, days = DOCS_DAYS): ISODate {
  const from = asked > `${year}-12-31` ? asked : `${year + 1}-01-01`;
  return addDays(from, days);
}

export interface DocsDue {
  date: ISODate;
  /** A date given when asking, or set by hand; false: worked out from when you asked. */
  given: boolean;
  /** Negative once it has passed. */
  daysLeft: number;
  overdue: boolean;
  /** What the client still has to send. */
  missing: number;
  /** Anything of it asked for yet. */
  asked: boolean;
}

/**
 * When the client's documents are due and whether they are late: the date given when asking (or set by hand), else
 * `days` after the last time you asked. Null when nothing is awaited from the client, or there is no date yet.
 */
export function docsDue(items: DocItem[], dueBy: ISODate | null, today: ISODate, year: number, days = DOCS_DAYS): DocsDue | null {
  const missing = fromClient(items).filter((d) => !d.done);
  if (!missing.length) return null;
  const asks = missing.map(lastAsked).filter((d): d is ISODate => !!d).sort();
  const date = dueBy ?? (asks.length ? defaultDocsDue(asks[asks.length - 1], year, days) : null);
  if (!date) return null;
  const daysLeft = diffDays(date, today);
  return { date, given: !!dueBy, daysLeft, overdue: daysLeft < 0, missing: missing.length, asked: asks.length > 0 };
}

/** The follow-up task's title. It names no year-end step, so the season doesn't take it for one. */
export const followUpTitle = (clientName: string) => `Follow up: year-end documents from ${clientName}`.slice(0, 200);

// ── Reading a pasted list ──────────────────────────────────────────────────────

export interface ParsedDoc { text: string; account: string | null; group: string | null; from: DocFrom | null; note: string }

const BULLET = /^(?:[-*+•●▪◦·–—]|\d{1,3}[.)]|[a-zA-Z][.)](?=\s))\s+/;
const CHECKBOX = /^\[[ xX✓]?\]\s*/;
const ACCOUNT = String.raw`(?:\d{4}(?:\s*[-–]\s*\d{4})?|\d{2}xx|\d{3}x)`;
const LEADING_ACCOUNT = new RegExp(String.raw`^(?:konto(?:nr\.?)?\s*|kto\.?\s*)?(${ACCOUNT})(?=[\s:.\-–—)]|$)[\s:.\-–—)]*`, 'i');
const INLINE_ACCOUNT = new RegExp(String.raw`\s*[([]?\b(?:konto(?:nr\.?)?|kto\.?|account)\s*(${ACCOUNT})\b[)\]]?`, 'i');
const BRACKET_ACCOUNT = new RegExp(String.raw`\s*\((${ACCOUNT})\)`, 'gi');
/** "(2026)" in brackets is a year, not an account. */
const yearLike = (a: string) => /^20[1-3]\d$/.test(a);
const WHO_MARK = /\s*[([](kunde(?:n)?|klient(?:en)?|client|regnskapsfører(?:en)?|byrået|oss|vi|meg|intern)[)\]]\s*/i;
/** "Be kunden om …", "Etterspør …": a request, worded to you. The document is what follows. */
const ASK = /^(?:vennligst\s+|kan du\s+)?(?:be (?:kunden|klienten|dem) om(?: å (?:sende|få|levere))?|etterspør|innhent(?:e)?|hent inn|få (?:tak i|inn)|kunden må (?:sende|levere)(?: inn)?|kunden sender|send(?:e)? (?:oss|meg|inn)|vi trenger|jeg trenger|trenger)\s*:?\s+/i;
/** A balance or an amount: it goes in the note, so the line reads as a request. */
const PAREN_BALANCE = /\s*\(([^()]*\b(?:saldo|kr\.?|nok)\s*(?:per 31\.12(?:\.\d{4})?)?\s*[:=]?\s*-?\d[^()]*)\)/i;
const BALANCE = /\s*(?:[,;]|\s[–—-])?\s*\b((?:bokført\s+)?saldo(?:\s+per\s+31\.12(?:\.\d{4})?)?\s*(?:er|:|=)?\s*(?:kr\.?|nok)?\s*-?\d[\d  .]*(?:,\d{1,2})?(?:\s*(?:kr|nok)\b)?)/i;
/** Why it is needed: the note, not the request. */
const WHY = /\s*(?:\s[–—-]\s*|[:;,]\s*|\(\s*|\.\s+)(?=(?:for å|slik at|så (?:vi|jeg)|som (?:dokumenterer|bekrefter|viser|underlag|grunnlag)|brukes (?:til|for|som)|trengs (?:for|til)|dette (?:er|gjelder|trengs|brukes)|for (?:avstemming|dokumentasjon|kontroll)|til (?:avstemming|dokumentasjon|kontroll)|nødvendig for|begrunnelse)(?![\p{L}\d]))/iu;
const SENTENCE = /(?<=[\p{L}\d)])\.\s+(?=\p{Lu})/u;
const ABBREV = /\b(?:ca|f\.eks|inkl|evt|bl\.a|mv|osv|nr|jf|ift|mht|kr|stk)$/i;
/** Work you do yourself rather than ask the client for: reconciling, checking, booking, or fetching from Tripletex or Altinn. */
const OWN_START = /^(?:avstem(?:me|ming|t)?|kontroller(?:e|t)?|kontroll av|bokfør(?:e|ing)?|beregn(?:e|ing)?|periodiser(?:e|ing)?|sammenlign(?:e|ing)?|påse|utarbeid(?:e|else)?|registrer(?:e|ing)?|oppdater(?:e|ing)?|eksporter(?:e)?|ta ut|skriv ut|hent ut)(?![\p{L}\d])/iu;
const OWN_ANY = /\bavstem(?:t|te|ming|mingen|mes)\b|\b(?:fra|i) (?:tripletex|altinn|regnskapssystemet|regnskapet|hovedboken|hovedbok)\b|\bfra skatteetaten\b|\bmot (?:hovedbok(?:en)?|a-melding(?:ene)?|reskontro(?:en)?)\b/i;
/** Lines around a list that aren't documents: notes, offers of more help. */
const ASIDE = /^(?:merk|merknad|nb|obs|tips|note|husk|kilde|forutsetning(?:er)?)\s*[:!.]|^(?:gi (?:meg )?beskjed|si (?:i)?fra|ta kontakt|ønsker du|vil du|jeg kan|lykke til|håper|trenger du)\b/i;
/** Headings whose lines are about the list, not in it. */
const ASIDE_HEADING = /^(?:merk(?:nad|nader)?|notat(?:er)?|kommentar(?:er)?|forutsetning(?:er)?|tips|om listen|kilder?|oppsummering)\b/i;
const capital = (s: string) => s.charAt(0).toLocaleUpperCase('nb') + s.slice(1);

const clean = (s: string) => s
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|__|`/g, '')
  .replace(/^[*_]+|[*_]+$/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const normAccount = (a: string) => a.replace(/\s*[-–]\s*/, '–').toLowerCase();

/** Who a "Hvem"/"Ansvar" cell or a marker like "(kunde)" points to. */
export function readWho(s: string): DocFrom | null {
  const t = s.toLowerCase();
  if (/kunde|klient|client|customer/.test(t)) return 'client';
  if (/regnskap|byrå|\boss\b|\bvi\b|\bmeg\b|selv|intern|accountant|tripletex|altinn|\bme\b/.test(t)) return 'me';
  return null;
}

const cut = (t: string, i: number, len: number, put = '') => (t.slice(0, i) + put + t.slice(i + len)).trim();
const tidy = (t: string) => t.replace(/^[\s:.\-–—,;]+/, '').replace(/[\s:;,]+$/, '').replace(/\s+[-–—]\s*$/, '').replace(/\s{2,}/g, ' ').trim();

/**
 * Account, who, the request and a note, from one line of a list. The request is what goes in the email: a
 * balance, or why it is needed, moves to the note, and "Be kunden om …" is taken off the front.
 */
function readItem(raw: string): { text: string; account: string | null; from: DocFrom | null; note: string } {
  let t = clean(raw);
  let account: string | null = null;
  let from: DocFrom | null = null;
  const notes: string[] = [];
  const lead = t.match(LEADING_ACCOUNT);
  // "1920 Bankinnskudd …", "Konto 1500–1599: …", "27xx MVA …"; a lone number with nothing after it is not a document.
  if (lead && t.slice(lead[0].length).trim()) { account = normAccount(lead[1]); t = t.slice(lead[0].length); }
  if (!account) {
    // "(konto 1920)" or "Bankinnskudd (1920):" comes out of the text; "på konto 1920" in a sentence stays in it.
    const inl = t.match(INLINE_ACCOUNT);
    if (inl) {
      account = normAccount(inl[1]);
      if (/[([]/.test(inl[0])) t = cut(t, inl.index!, inl[0].length);
    } else {
      const br = [...t.matchAll(BRACKET_ACCOUNT)].find((m) => !yearLike(m[1]));
      if (br) { account = normAccount(br[1]); t = cut(t, br.index!, br[0].length); }
    }
  }
  const who = t.match(WHO_MARK);
  if (who) { from = readWho(who[1]); t = cut(t, who.index!, who[0].length, ' '); }
  if (!from && /\b(fra|av) kunden\b|\bkunden (må|sender|skal)/i.test(t)) from = 'client';
  t = tidy(t);
  // "Be kunden om …", also after a label: "Bankinnskudd: be kunden om å sende kontoutskrift".
  const label = t.match(/^[^:]{1,60}:\s+/)?.[0] ?? '';
  for (const pre of label ? ['', label] : ['']) {
    const ask = t.slice(pre.length).match(ASK);
    if (ask && t.slice(pre.length + ask[0].length).trim()) { t = pre + t.slice(pre.length + ask[0].length); from ??= 'client'; break; }
  }

  const pb = t.match(PAREN_BALANCE);
  if (pb) { notes.push(capital(tidy(pb[1]))); t = cut(t, pb.index!, pb[0].length); }
  const bal = t.match(BALANCE);
  if (bal && bal.index! > 0) { notes.push(capital(tidy(bal[1].replace(/[.\s]+$/, '')))); t = cut(t, bal.index!, bal[0].length); }
  const why = t.match(WHY);
  if (why && why.index! > 0 && /\p{L}/u.test(t.slice(0, why.index))) {
    notes.push(capital(tidy(t.slice(why.index! + why[0].length).replace(/\)\s*$/, ''))));
    t = t.slice(0, why.index);
  } else {
    const s = t.match(SENTENCE);
    if (s && !ABBREV.test(t.slice(0, s.index))) { notes.push(tidy(t.slice(s.index! + s[0].length))); t = t.slice(0, s.index! + 1); }
  }
  t = tidy(t);
  if (t.endsWith('.') && !/(?:^|\s)(?:mv|osv|m\.m|etc|inkl|evt|ca|mm)\.$/i.test(t)) t = t.slice(0, -1);
  if (!from && (OWN_START.test(t) || OWN_ANY.test(t))) from = 'me';
  return { text: capital(t).slice(0, LIMITS.text), account, from, note: notes.map((n) => n.replace(/\.$/, '')).filter(Boolean).join(' · ') };
}

type Role = 'account' | 'name' | 'text' | 'group' | 'from' | 'note' | 'balance';
const HEADER: [Role, RegExp][] = [
  ['name', /^(konto)?navn$|kontonavn|account name/i],
  ['account', /^(konto(nr|nummer)?\.?|kto\.?|account( no\.?| number)?|nr\.?)$/i],
  ['text', /dokument|beskrivelse|description|document|hva\b|tekst|item|krav|trengs|underlag|bilag|requirement|needed|what/i],
  ['group', /område|kategori|gruppe|category|area|seksjon|section|^type$/i],
  ['from', /ansvar|hvem|kilde|^fra$|source|responsib|who|innhent|skaffe|provided/i],
  ['balance', /saldo|balance|beløp|amount/i],
  ['note', /merknad|kommentar|note|comment|status|frist/i],
];

function splitRow(line: string): string[] {
  const t = line.trim();
  if (t.startsWith('|')) return t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  return line.split('\t').map((c) => c.trim());
}

function readTable(rows: string[][], group: string | null, account: string | null): ParsedDoc[] {
  const body = rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c) || c === ''));
  if (!body.length) return [];
  const head = body[0];
  const roles = new Map<number, Role>();
  const isHeader = !head.some((c) => new RegExp(`^${ACCOUNT}$`, 'i').test(c)) && head.some((c) => HEADER.some(([, re]) => re.test(c)));
  if (isHeader) {
    head.forEach((c, i) => {
      const role = HEADER.find(([r, re]) => re.test(c) && ![...roles.values()].includes(r))?.[0];
      if (role) roles.set(i, role);
    });
  }
  const rest = isHeader ? body.slice(1) : body;
  const col = (r: Role) => [...roles].find(([, x]) => x === r)?.[0];
  return rest.flatMap((cells): ParsedDoc[] => {
    let acct = col('account') !== undefined ? cells[col('account')!] ?? '' : '';
    let textCell = col('text') !== undefined ? cells[col('text')!] ?? '' : '';
    if (!isHeader || col('text') === undefined) {
      // No header to go by: the account is the cell that looks like one, the text the longest of the others.
      const ai = cells.findIndex((c) => new RegExp(`^${ACCOUNT}$`, 'i').test(clean(c)));
      if (!acct && ai >= 0) acct = cells[ai];
      const others = cells.filter((_c, i) => i !== ai && !roles.has(i));
      textCell = textCell || others.sort((a, b) => b.length - a.length)[0] || '';
    }
    const item = readItem(textCell);
    const name = col('name') !== undefined ? clean(cells[col('name')!] ?? '') : '';
    const text = name && item.text && !item.text.toLowerCase().includes(name.toLowerCase()) ? `${name}: ${item.text}` : item.text || name;
    if (!text) return [];
    const who = col('from') !== undefined ? readWho(cells[col('from')!] ?? '') : null;
    const bal = col('balance') !== undefined ? clean(cells[col('balance')!] ?? '') : '';
    const note = [bal && `Saldo ${bal}`, col('note') !== undefined ? clean(cells[col('note')!] ?? '') : '', item.note].filter(Boolean).join(' · ');
    const g = col('group') !== undefined ? clean(cells[col('group')!] ?? '') : '';
    const a = clean(acct).match(new RegExp(`^${ACCOUNT}`, 'i'))?.[0];
    return [{ text: text.slice(0, LIMITS.text), account: a ? normAccount(a) : item.account ?? account, group: g || group, from: who ?? item.from, note: note.slice(0, LIMITS.note) }];
  });
}

type Line = { raw: string; text: string; indent: number; kind: 'blank' | 'rule' | 'table' | 'heading' | 'list' | 'plain'; bullet?: boolean };

function classify(raw: string): Line {
  const indent = (raw.match(/^[ \t]*/)?.[0] ?? '').replace(/\t/g, '    ').length;
  const t = raw.trim();
  const line = (kind: Line['kind'], text = t): Line => ({ raw, text, indent, kind });
  if (!t) return line('blank');
  if (/^([-*_=])\1{2,}$/.test(t)) return line('rule');
  if ((t.startsWith('|') && t.indexOf('|', 1) > 0) || raw.replace(/^\t+/, '').includes('\t')) return line('table');
  if (/^#{1,6}\s+/.test(t)) return line('heading', t.replace(/^#{1,6}\s+/, ''));
  if (/^(\*\*|__)[^*_]+(\*\*|__):?$/.test(t)) return line('heading');
  if (BULLET.test(t) || CHECKBOX.test(t)) return { ...line('list', t.replace(BULLET, '').replace(CHECKBOX, '')), bullet: true };
  if (LEADING_ACCOUNT.test(t) && t.replace(LEADING_ACCOUNT, '').trim()) return line('list');
  return line('plain');
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const INTRO = /^(her (er|følger)|nedenfor|under følger|følgende|dette trenger|here (is|are)|below)\b/i;

/**
 * Reads a list as an assistant, an email or a spreadsheet gives it: bullet or numbered lines, headings ("## Bank",
 * "**Lønn**", "Merverdiavgift:", or a line with items indented under it), markdown tables and cells copied from Excel.
 * An account at the start of a line ("1920 …", "Konto 2740: …", "27xx …") or in brackets is taken out; so is who
 * provides it, when a column or a marker like "(kunde)" says so. Prose around the list is left out.
 */
export function parseDocList(input: string): ParsedDoc[] {
  const lines = input.replace(/\r\n?/g, '\n').split('\n').map(classify);
  const next = (i: number) => { for (let j = i + 1; j < lines.length; j++) if (lines[j].kind !== 'blank') return lines[j]; return null; };
  // With bullets, numbers or a table there is a list, and other plain lines around it are prose.
  const listy = lines.some((l) => l.bullet || l.kind === 'table');
  const out: ParsedDoc[] = [];
  let group: string | null = null;
  let groupAccount: string | null = null;
  let aside = false;
  const heading = (text: string) => {
    // "Her er listen:" introduces the list; it isn't an area. "Merknader:" heads notes about the list, not documents.
    aside = ASIDE_HEADING.test(clean(text).replace(/^\d{1,2}[.)]\s*/, ''));
    if (INTRO.test(clean(text)) || aside) { group = null; groupAccount = null; return; }
    const it = readItem(text.replace(/:$/, ''));
    group = (it.text.replace(/^\d{1,2}[.)]\s*/, '').replace(/:$/, '').trim() || null)?.slice(0, LIMITS.group) ?? null;
    groupAccount = it.account;
  };
  // Under an account's heading ("1920 Bankinnskudd"), an item says which account it is for, so that two banks'
  // statements don't read as the same document, in the list or in the email.
  const push = (it: ReturnType<typeof readItem>) => {
    if (!it.text || aside) return;
    const named = !it.account && groupAccount && group && !it.text.toLowerCase().includes(group.toLowerCase());
    out.push({ text: (named ? `${group}: ${it.text}` : it.text).slice(0, LIMITS.text), account: it.account ?? groupAccount, group, from: it.from, note: it.note });
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.kind === 'blank' || l.kind === 'rule') continue;
    if (l.kind === 'table') {
      const block: string[][] = [];
      while (i < lines.length && lines[i].kind === 'table') { block.push(splitRow(lines[i].raw)); i++; }
      i--;
      if (!aside) out.push(...readTable(block, group, groupAccount));
      continue;
    }
    if (l.kind === 'heading') { heading(l.text); continue; }
    const n = next(i);
    const leadsList = !!n && (n.kind === 'list' || n.kind === 'table');
    if (l.kind === 'list') {
      // A list line with lines indented under it is their heading.
      if (n && n.kind === 'list' && n.indent > l.indent) { heading(l.text); continue; }
      if (!ASIDE.test(clean(l.text))) push(readItem(l.text));
      continue;
    }
    // A plain line: a heading when it ends with a colon or introduces a list, prose around a list, or an item.
    const t = clean(l.text);
    if (t.endsWith(':')) { if (words(t) <= 8) heading(t); continue; }
    if (leadsList && words(t) <= 10) { heading(t); continue; }
    if (listy || ASIDE.test(t)) continue;
    push(readItem(t));
  }
  const seen = new Set<string>();
  return out.filter((d) => {
    const k = `${d.account ?? ''}|${docKey(d.text)}`;
    if (!docKey(d.text) || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, MAX_DOCS);
}

// ── The question for Tripletex's assistant ─────────────────────────────────────

/** Stands for the season's year in a question you keep, so it works for next year too. */
export const YEAR_MARK = '{år}';
export const PROMPT_MAX = 3000;

/**
 * Ledger's question. It asks only for what the client has to send, one line each with the account first, worded
 * so a line can go straight into the email. It holds nothing about the client: Tripletex's assistant already has
 * the company open.
 */
export const DEFAULT_PROMPT = [
  `Jeg skal gjøre årsoppgjøret for ${YEAR_MARK} for dette selskapet. Gå gjennom balansekontoene med saldo per 31.12.${YEAR_MARK} og bokføringen i ${YEAR_MARK}, og lag en liste over dokumentasjonen jeg må be kunden om.`,
  '',
  'Ta bare med det kunden selv må sende meg, for eksempel årsoppgaver og saldobekreftelser fra bank, lån og leasing, varetelling, fakturaer for større kjøp, nye avtaler og protokoller. '
    + `Ta også med bilag i ${YEAR_MARK} som mangler vedlegg, samlet på én linje per konto. Ikke ta med noe jeg kan hente, avstemme eller beregne selv i Tripletex eller Altinn.`,
  '',
  'Svar bare med listen, uten innledning, overskrifter eller forklaringer:',
  '- én linje per dokument, som begynner med «- »',
  `- kontonummeret først når det gjelder en bestemt konto, for eksempel «- 1920 Kontoutskrift per 31.12.${YEAR_MARK}»`,
  '- kort, og skrevet slik at linjen kan stå rett i en e-post til kunden',
].join('\n');

/** The question to copy: yours when you have saved one, else Ledger's, with the season's year filled in. */
export function assistantPrompt(year: number, own = ''): string {
  return (own.trim() || DEFAULT_PROMPT).replaceAll(YEAR_MARK, String(year));
}

/** A question as you edited it, to keep: the season's year stands for any year; Ledger's own question is kept as none. */
export function promptToKeep(text: string, year: number): string {
  const t = text.replace(/\r\n?/g, '\n').trim().replaceAll(String(year), YEAR_MARK).slice(0, PROMPT_MAX);
  return t === DEFAULT_PROMPT ? '' : t;
}
