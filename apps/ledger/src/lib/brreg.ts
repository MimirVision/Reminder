// Enhetsregisteret (Brønnøysundregistrene): public facts about a Norwegian company, looked up by organisasjonsnummer.
// Only the number leaves the app, and only when the user asks for a lookup. From the answer Ledger keeps the few
// facts it uses (company form, VAT, employees, industry, the last filed accounts and who holds the main roles) and
// never birth dates, addresses or anything else in the register.

import type { ISODate } from './dates';
import type { CompanyForm, YearEndProfile } from './yearEnd';

export const BRREG_API = 'https://data.brreg.no/enhetsregisteret/api';

export interface RegistryInfo {
  /** The day the facts were fetched. */
  fetchedOn: ISODate;
  name: string;
  /** Organisasjonsform code: AS, ASA, ENK, ANS, DA, SA, NUF… */
  form: string;
  formLabel: string;
  /** Registered in Merverdiavgiftsregisteret. */
  vat: boolean;
  /** Employees as registered, or null when none is registered. */
  employees: number | null;
  /** Næringskode and its text, e.g. "43.320 Snekkerarbeid". */
  industry: string;
  founded: ISODate | null;
  /** The last regnskapsår whose annual accounts have been filed with Regnskapsregisteret. */
  lastAccounts: number | null;
  bankrupt: boolean;
  /** Under avvikling, or forced dissolution. */
  dissolving: boolean;
  /** Daglig leder, or the owner (innehaver) of an ENK. */
  manager: string | null;
  /** Styrets leder. */
  chair: string | null;
  /** The registered auditor firm, if any: the company is then audited. */
  auditor: string | null;
  /** The registered accounting firm, if any. */
  accountant: string | null;
  /** Ledger's own: suggestions from these facts you said aren't needed ("add-vat"…). Kept across refreshes. */
  dismissed?: string[];
}

/** Digits only. */
export const cleanOrgNumber = (s: string) => s.replace(/\D/g, '');

/** Nine digits with a valid modulus 11 check digit. */
export function isOrgNumber(s: string): boolean {
  const d = cleanOrgNumber(s);
  if (!/^[0-9]{9}$/.test(d) || s.replace(/[\s.-]/g, '') !== d) return false;
  const weights = [3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(d[i]), 0);
  const check = 11 - (sum % 11);
  if (check === 10) return false;
  return (check === 11 ? 0 : check) === Number(d[8]);
}

/** "923609016" → "923 609 016". */
export const formatOrgNumber = (s: string | null | undefined) => {
  const d = cleanOrgNumber(s ?? '');
  return d.length === 9 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : (s ?? '');
};

/** Problems with an org number as typed, or null (an empty field is fine: the number is optional). */
export function orgNumberError(s: string): string | null {
  const t = s.trim();
  if (!t) return null;
  if (cleanOrgNumber(t).length !== 9) return 'An organisasjonsnummer has nine digits.';
  if (!isOrgNumber(t)) return 'That isn’t a valid organisasjonsnummer. Check the digits.';
  return null;
}

export class BrregError extends Error {
  constructor(message: string, readonly kind: 'invalid' | 'not-found' | 'deleted' | 'offline' | 'failed') {
    super(message);
  }
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const iso = (v: unknown): ISODate | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? (v as ISODate) : null);

function personName(p: Json | undefined): string | null {
  const n = p?.navn;
  if (!n) return null;
  const s = [n.fornavn, n.mellomnavn, n.etternavn].map(str).filter(Boolean).join(' ');
  return s || null;
}
function entityName(e: Json | undefined): string | null {
  if (!e) return null;
  const n = Array.isArray(e.navn) ? e.navn.map(str).filter(Boolean).join(' ') : str(e.navn);
  return n || null;
}

/** Who holds a role, or null. Roles that have ended are skipped; birth dates are never read. */
function holder(roller: Json | null, ...codes: string[]): string | null {
  const groups: Json[] = Array.isArray(roller?.rollegrupper) ? roller.rollegrupper : [];
  for (const code of codes) {
    for (const g of groups) {
      for (const r of Array.isArray(g?.roller) ? g.roller : []) {
        if (r?.type?.kode !== code || r.avregistrert || r.fratraadt) continue;
        const name = personName(r.person) ?? entityName(r.enhet);
        if (name) return name;
      }
    }
  }
  return null;
}

/** The facts Ledger keeps, from the register's answers (the entity, and its roles when they could be read). */
export function parseRegistry(enhet: Json, roller: Json | null, today: ISODate): RegistryInfo {
  const last = Number.parseInt(str(enhet.sisteInnsendteAarsregnskap), 10);
  const code = str(enhet.organisasjonsform?.kode);
  const industry = enhet.naeringskode1 ? [str(enhet.naeringskode1.kode), str(enhet.naeringskode1.beskrivelse)].filter(Boolean).join(' ') : '';
  return {
    fetchedOn: today,
    name: str(enhet.navn),
    form: code,
    formLabel: str(enhet.organisasjonsform?.beskrivelse),
    vat: enhet.registrertIMvaregisteret === true,
    employees: enhet.harRegistrertAntallAnsatte === false ? null : typeof enhet.antallAnsatte === 'number' ? enhet.antallAnsatte : null,
    industry,
    founded: iso(enhet.stiftelsesdato) ?? iso(enhet.registreringsdatoEnhetsregisteret),
    lastAccounts: Number.isInteger(last) && last > 1900 ? last : null,
    bankrupt: enhet.konkurs === true,
    dissolving: enhet.underAvvikling === true || enhet.underTvangsavviklingEllerTvangsopplosning === true,
    manager: holder(roller, 'DAGL', 'INNH'),
    chair: holder(roller, 'LEDE'),
    auditor: holder(roller, 'REVI'),
    accountant: holder(roller, 'REGN'),
  };
}

/** Reads a stored registry copy defensively (it is plain json in the database). */
export function readRegistry(raw: unknown): RegistryInfo | null {
  const r = raw as Partial<RegistryInfo> | null | undefined;
  if (!r || typeof r !== 'object' || typeof r.name !== 'string' || !iso(r.fetchedOn)) return null;
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    fetchedOn: r.fetchedOn as ISODate, name: r.name, form: typeof r.form === 'string' ? r.form : '', formLabel: typeof r.formLabel === 'string' ? r.formLabel : '',
    vat: r.vat === true, employees: typeof r.employees === 'number' ? r.employees : null, industry: typeof r.industry === 'string' ? r.industry : '',
    founded: iso(r.founded), lastAccounts: Number.isInteger(r.lastAccounts) ? (r.lastAccounts as number) : null,
    bankrupt: r.bankrupt === true, dissolving: r.dissolving === true,
    manager: s(r.manager), chair: s(r.chair), auditor: s(r.auditor), accountant: s(r.accountant),
    ...dismissedOf(r.dismissed),
  };
}

function dismissedOf(v: unknown): { dismissed?: string[] } {
  const list = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[a-z-]{1,20}$/.test(x)))].slice(0, 10) : [];
  return list.length ? { dismissed: list } : {};
}

/** New facts for the same company keep the suggestions dismissed on the old ones. */
export function carryDismissed(next: RegistryInfo, prev: unknown): RegistryInfo {
  const out: RegistryInfo = { ...next };
  delete out.dismissed;
  return { ...out, ...dismissedOf(readRegistry(prev)?.dismissed) };
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<{ status: number; body: Json | null }> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new BrregError('Brønnøysundregistrene couldn’t be reached. Check the connection and try again.', 'offline');
  }
  if (!res.ok) return { status: res.status, body: null };
  try {
    return { status: res.status, body: (await res.json()) as Json };
  } catch {
    throw new BrregError('Brønnøysundregistrene sent an answer Ledger couldn’t read.', 'failed');
  }
}

/** Looks a company up in Enhetsregisteret. Sends only the organisasjonsnummer. */
export async function lookupRegistry(orgNumber: string, today: ISODate, fetchImpl: typeof fetch = fetch): Promise<RegistryInfo> {
  const org = cleanOrgNumber(orgNumber);
  if (!isOrgNumber(org)) throw new BrregError('That isn’t a valid organisasjonsnummer. Check the digits.', 'invalid');
  const [enhet, roller] = await Promise.all([
    getJson(`${BRREG_API}/enheter/${org}`, fetchImpl),
    getJson(`${BRREG_API}/enheter/${org}/roller`, fetchImpl).catch(() => ({ status: 0, body: null })),
  ]);
  if (enhet.status === 404) throw new BrregError(`No company with number ${formatOrgNumber(org)} in Enhetsregisteret.`, 'not-found');
  if (enhet.status === 410) throw new BrregError(`${formatOrgNumber(org)} has been deleted from Enhetsregisteret.`, 'deleted');
  if (!enhet.body) throw new BrregError(`Brønnøysundregistrene answered with an error (${enhet.status}). Try again later.`, 'failed');
  return parseRegistry(enhet.body, roller.body, today);
}

/** Ledger's company form for a register code. */
export function formFromRegistry(code: string): CompanyForm {
  switch (code) {
    case 'AS': case 'ASA': return 'AS';
    case 'ENK': return 'ENK';
    case 'ANS': case 'DA': return 'ANS';
    case 'SA': return 'SA';
    default: return 'other';
  }
}

/** A year-end profile with what the register knows: form, audited, employees and VAT. The rest stays as it was. */
export function profileFromRegistry(profile: YearEndProfile, info: RegistryInfo): YearEndProfile {
  return {
    ...profile,
    form: info.form ? formFromRegistry(info.form) : profile.form,
    audited: !!info.auditor,
    employees: info.employees == null ? profile.employees : info.employees > 0,
    vat: info.vat,
  };
}

/** What the register says differently from a profile, in words. Empty when they agree. */
export function profileDifferences(profile: YearEndProfile, info: RegistryInfo): string[] {
  const next = profileFromRegistry(profile, info);
  const out: string[] = [];
  if (next.form !== profile.form) out.push(`Company form ${profile.form} → ${next.form}`);
  if (next.audited !== profile.audited) out.push(next.audited ? `Audited (auditor ${info.auditor})` : 'Not audited (no auditor registered)');
  if (next.employees !== profile.employees) out.push(next.employees ? `Employees (${info.employees})` : 'No employees registered');
  if (next.vat !== profile.vat) out.push(next.vat ? 'VAT registered' : 'Not VAT registered');
  return out;
}

/** True when the register shows the accounts for a regnskapsår as filed. */
export const accountsFiled = (info: RegistryInfo | null | undefined, year: number) => !!info && info.lastAccounts != null && info.lastAccounts >= year;

const KEEP_UPPER = new Set(['AS', 'ASA', 'ENK', 'ANS', 'DA', 'SA', 'NUF', 'BA', 'KS', 'IKS', 'SE', 'II', 'III', 'IV']);
const KEEP_LOWER = new Set(['og', 'i', 'på', 'av', 'for', 'til', 'med', 'de', 'and', 'of']);

/** The register writes names in capitals; "NORDVIK BIL OG BÅT AS" reads better as "Nordvik Bil og Båt AS". */
export function prettyCompanyName(name: string): string {
  if (name !== name.toUpperCase()) return name.trim();
  return name.trim().split(/(\s+|-|\/)/).map((w, i) => {
    if (!/\p{L}/u.test(w)) return w;
    if (KEEP_UPPER.has(w)) return w;
    const lower = w.toLocaleLowerCase('nb');
    if (i > 0 && KEEP_LOWER.has(lower)) return lower;
    // Letters with digits (3D, B2B) and two-letter initialisms keep their capitals.
    if (/\d/.test(w)) return w;
    return lower.charAt(0).toLocaleUpperCase('nb') + lower.slice(1);
  }).join('');
}

/** The register's own public page for a company, for the user to open. */
export const registryPage = (orgNumber: string) => `https://virksomhet.brreg.no/oppslag/enheter/${cleanOrgNumber(orgNumber)}`;
