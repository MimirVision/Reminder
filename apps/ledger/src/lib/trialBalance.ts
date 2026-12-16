// The saldobalanse (trial balance) for a client's year-end, checked against its document list: every balance-sheet
// account with a balance should have something on the list that documents it, or be marked as needing nothing. It is
// pasted from Tripletex (the table, or its export to Excel or CSV). Ledger only reads it, and keeps the balance-sheet
// accounts with the client's season (ledger_year_ends.data): nothing is sent anywhere.
import { isISODate, type ISODate } from './dates';
import type { DocFrom, DocItem } from './yearEndDocs';

export interface TbAccount { account: string; name: string; balance: number }
export interface TrialBalance {
  /** When it was pasted. */
  on: ISODate;
  /** The balance-sheet accounts (1000–2999) with a balance, by account number. */
  accounts: TbAccount[];
  /** Accounts you marked as needing no documentation. */
  ok: string[];
}
export const TB_MAX = 400;
const NAME_MAX = 80;

const isAccount = (s: unknown): s is string => typeof s === 'string' && /^\d{4}$/.test(s);
/** In the balance sheet: assets, equity and liabilities. Income and costs (3000–8999) aren't documented this way. */
export const inBalanceSheet = (account: string) => account >= '1000' && account <= '2999';

/** Reads a stored saldobalanse defensively; anything malformed is dropped. */
export function readTb(raw: unknown): TrialBalance | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isISODate(r.on) || !Array.isArray(r.accounts)) return null;
  const seen = new Set<string>();
  const accounts = r.accounts.flatMap((v): TbAccount[] => {
    if (!v || typeof v !== 'object') return [];
    const a = v as Record<string, unknown>;
    const balance = Number(a.balance);
    if (!isAccount(a.account) || seen.has(a.account) || typeof a.balance !== 'number' || !Number.isFinite(balance)) return [];
    seen.add(a.account);
    return [{ account: a.account, name: typeof a.name === 'string' ? a.name.trim().slice(0, NAME_MAX) : '', balance: Math.round(balance * 100) / 100 }];
  }).slice(0, TB_MAX);
  const ok = Array.isArray(r.ok) ? [...new Set(r.ok.filter(isAccount))].slice(0, TB_MAX) : [];
  return { on: r.on, accounts, ok };
}

// ── Reading a pasted saldobalanse ──────────────────────────────────────────────

/**
 * An amount as Tripletex, Excel or a PDF writes it: "245 310,00", "-88 200", "1.234,50", "1,234.50", "(1 200,00)",
 * "1 200,00-", "kr 500". Null when it isn't one.
 */
export function readAmount(s: string): number | null {
  let t = s.trim().replace(/^(kr|nok)\.?\s*/i, '').replace(/\s*(kr|nok)\.?$/i, '').replace(/[\s  ']/g, '').replace(/[−–—]/g, '-');
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (/^[\d.,]+-$/.test(t)) { neg = !neg; t = t.slice(0, -1); }
  if (t.startsWith('-')) { neg = !neg; t = t.slice(1); }
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const comma = t.lastIndexOf(','), dot = t.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (comma >= 0) t = /^\d{1,3}(,\d{3}){2,}$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round((neg ? -n : n) * 100) / 100 : null;
}

type Role = 'account' | 'name' | 'closing' | 'opening' | 'movement' | 'saldo';
const HEADER: [Role, RegExp][] = [
  ['account', /^(konto(nr|nummer)?\.?|kto\.?|nr\.?|nummer|account( no\.?| number)?)$/i],
  ['name', /navn|beskrivelse|tekst|name|description/i],
  ['closing', /utgående|\bub\b|31\.12|closing|sluttsaldo|utg\.?\s*saldo|ending/i],
  ['opening', /inngående|\bib\b|01\.01|1\.1\.|opening|inng\.?\s*saldo|åpningsbalanse/i],
  ['movement', /endring|bevegelse|periode|debet|kredit|debit|credit|movement|change/i],
  ['saldo', /saldo|beløp|balanse|balance|amount/i],
];
const ACCOUNT_CELL = /^(\d{4})(?![\d.,])\s*[-–:.]?\s*(.*)$/;
const SUM = /^(sum|total|totalt|resultat|balanse)\b/i;
/** Amounts in a line of text, as a PDF copies them: only with øre, so "120 000,00 125 310,00" splits right. */
const SPACED_AMOUNT = /(?:^|\s)(\(?[-−]?\d{1,3}(?:[  .]\d{3})*,\d{2}\)?-?)(?=\s|$)/g;

function splitRows(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() && !/^\s*\|?\s*:?-{2,}/.test(l));
  if (lines.some((l) => l.includes('\t'))) return lines.map((l) => l.split('\t').map((c) => c.trim()));
  if (lines.filter((l) => l.includes(';')).length >= Math.max(1, lines.length / 2)) return lines.map((l) => l.split(';').map((c) => c.trim().replace(/^"|"$/g, '')));
  if (lines.some((l) => l.trim().startsWith('|'))) return lines.map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
  // Plain text: "1920 Bankinnskudd 120 000,00 125 310,00 245 310,00" → account and name, then the amounts.
  return lines.map((l) => {
    const t = l.trim();
    const amounts = [...t.matchAll(SPACED_AMOUNT)];
    if (!amounts.length) return [t];
    return [t.slice(0, amounts[0].index).trim(), ...amounts.map((m) => m[1])];
  });
}

export interface TbRead {
  /** The balance-sheet accounts with a balance. */
  accounts: TbAccount[];
  /** Rows with an account number that were read. */
  read: number;
  /** Income and cost accounts, left out. */
  results: number;
  /** Balance-sheet accounts with nothing on them, left out. */
  zero: number;
}

/**
 * Reads a saldobalanse as it is copied or exported: a table with columns (tabs from a web page or Excel, semicolons
 * from CSV, or a markdown table), or lines of text from a PDF. With a header, the closing balance ("Utgående saldo",
 * "UB", "Saldo 31.12") is used; without one, the last amount on the row. "1920 Bankinnskudd" in one cell is split.
 */
export function readTrialBalance(text: string): TbRead {
  const rows = splitRows(text);
  const roles = new Map<number, Role>();
  let start = 0;
  const headerAt = rows.findIndex((r) => !r.some((c) => ACCOUNT_CELL.test(c)) && r.filter((c) => HEADER.some(([, re]) => re.test(c))).length >= 2);
  if (headerAt >= 0 && headerAt < 10) {
    rows[headerAt].forEach((c, i) => {
      const role = HEADER.find(([, re]) => re.test(c))?.[0];
      if (role) roles.set(i, role);
    });
    start = headerAt + 1;
  }
  const cols = (r: Role) => [...roles].filter(([, x]) => x === r).map(([i]) => i);
  const balanceCol = cols('closing').at(-1) ?? cols('saldo').at(-1);
  const byAccount = new Map<string, TbAccount>();
  let read = 0, results = 0, zero = 0;
  for (const cells of rows.slice(start)) {
    const ai = cols('account')[0] ?? cells.findIndex((c) => ACCOUNT_CELL.test(c));
    const m = ai !== undefined && ai >= 0 ? (cells[ai] ?? '').match(ACCOUNT_CELL) : null;
    if (!m || SUM.test(cells.join(' '))) continue;
    const account = m[1];
    const nameCol = cols('name')[0];
    const name = (nameCol !== undefined ? cells[nameCol] ?? '' : m[2] || cells.find((c, i) => i !== ai && c && readAmount(c) === null) || '').trim().slice(0, NAME_MAX);
    const amounts = cells.map((c, i) => (i === ai || i === nameCol ? null : readAmount(c)));
    const balance = balanceCol !== undefined ? readAmount(cells[balanceCol] ?? '') : amounts.filter((a): a is number => a !== null).at(-1) ?? null;
    if (balance === null) continue;
    read++;
    if (!inBalanceSheet(account)) { results++; continue; }
    if (Math.abs(balance) < 0.005) { zero++; continue; }
    byAccount.set(account, { account, name, balance });
  }
  const accounts = [...byAccount.values()].sort((a, b) => a.account.localeCompare(b.account)).slice(0, TB_MAX);
  return { accounts, read, results, zero };
}

// ── Checked against the document list ──────────────────────────────────────────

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

/** The items that document an account: by their account, or the number in their text ("… på konto 1920"). */
export function docsFor(account: string, items: DocItem[]): DocItem[] {
  const inText = new RegExp(`(?<![\\d.,])${account}(?![\\d])`);
  return items.filter((d) => !d.na && (accountIn(d.account, account) || inText.test(d.text)));
}

export type TbState = 'documented' | 'ok' | 'missing';
export interface TbRow extends TbAccount { state: TbState; docs: DocItem[] }
export interface TbCheck { rows: TbRow[]; documented: number; ok: number; missing: number; total: number }

/** Each account with a balance: documented by something on the list, marked as needing nothing, or missing. */
export function checkTb(tb: TrialBalance, items: DocItem[]): TbCheck {
  const ok = new Set(tb.ok);
  const rows = tb.accounts.map((a): TbRow => {
    const docs = docsFor(a.account, items);
    return { ...a, docs, state: docs.length ? 'documented' : ok.has(a.account) ? 'ok' : 'missing' };
  });
  const n = (s: TbState) => rows.filter((r) => r.state === s).length;
  return { rows, documented: n('documented'), ok: n('ok'), missing: n('missing'), total: rows.length };
}

/** What usually documents an account at year end, and who provides it. A suggestion: it can be reworded. */
export function suggestDoc(a: Pick<TbAccount, 'account' | 'name'>, year: number): { text: string; from: DocFrom } {
  const at = `per 31.12.${year}`;
  const n = Number(a.account);
  const name = a.name.trim() || `konto ${a.account}`;
  const by = (from: DocFrom, text: string) => ({ from, text: text.slice(0, 300) });
  // Inside a sentence the account's name reads in lower case ("for driftskonto DNB"); "DNB" alone stays as it is.
  const low = /^\p{Lu}\p{Ll}/u.test(name) ? name.charAt(0).toLocaleLowerCase('nb') + name.slice(1) : name;
  if (n >= 1900 && n <= 1999) return /kasse|kontant/i.test(name) ? by('client', `Kassetelling ${at} (${name})`) : by('client', `Kontoutskrift ${at} for ${low}`);
  if (n >= 1400 && n <= 1499) return by('client', `Varetelling ${at} for ${low}, med antall og innkjøpspris`);
  if (n >= 1300 && n <= 1399) return by('client', `Årsoppgave eller saldobekreftelse ${at} for ${low}`);
  if (n >= 2200 && n <= 2399) return by('client', `Årsoppgave eller saldobekreftelse ${at} for ${low}`);
  if (n >= 2800 && n <= 2899) return by('client', `Protokoll med vedtaket om ${low}`);
  if (n >= 1000 && n <= 1299) return by('me', `Anleggsregister med avskrivninger for ${low} ${at}`);
  if (n >= 1500 && n <= 1519) return by('me', `Kundereskontro ${at}, avstemt mot ${a.account} ${name}`);
  if (n >= 2400 && n <= 2499) return by('me', `Leverandørreskontro ${at}, avstemt mot ${a.account} ${name}`);
  if (n >= 2000 && n <= 2099) return by('me', `Avstemming av ${low} ${at}`);
  if (n >= 2500 && n <= 2599) return by('me', `Skatteberegning og skattekontoen for ${low}`);
  if ((n >= 2600 && n <= 2699) || /arbeidsgiveravgift|forskuddstrekk|skattetrekk/i.test(name)) return by('me', `${name} ${at}, avstemt mot A-meldingene`);
  if (n >= 2700 && n <= 2799) return by('me', `${name} ${at}, avstemt mot MVA-meldingene`);
  if (/feriepeng/i.test(name)) return by('me', `Feriepengeliste ${at} for ${low}`);
  return by('me', `Spesifikasjon av ${a.account} ${name} ${at}`);
}

/** "245 310,00" */
export const formatAmount = (n: number) => n.toLocaleString('nb-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/−/g, '-');
