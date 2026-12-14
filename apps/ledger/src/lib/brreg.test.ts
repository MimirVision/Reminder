import { describe, expect, it, vi } from 'vitest';
import {
  accountsFiled, BrregError, carryDismissed, formatOrgNumber, isOrgNumber, lookupRegistry, orgNumberError, parseRegistry, profileDifferences, profileFromRegistry,
  readRegistry,
} from './brreg';
import type { YearEndProfile } from './yearEnd';

// Fictional company, in the register's shape. The number has a valid check digit but is made up.
const ORG = '812345672';
const ENHET = {
  organisasjonsnummer: ORG,
  navn: 'NORDVIK SNEKKERI AS',
  organisasjonsform: { kode: 'AS', beskrivelse: 'Aksjeselskap' },
  registrertIMvaregisteret: true,
  harRegistrertAntallAnsatte: true,
  antallAnsatte: 4,
  naeringskode1: { kode: '43.320', beskrivelse: 'Snekkerarbeid' },
  stiftelsesdato: '2015-03-02',
  sisteInnsendteAarsregnskap: '2025',
  konkurs: false,
  underAvvikling: false,
  underTvangsavviklingEllerTvangsopplosning: false,
  forretningsadresse: { adresse: ['Fjordveien 1'], postnummer: '0000', poststed: 'NORDVIK' },
};
const ROLLER = {
  rollegrupper: [
    { type: { kode: 'DAGL' }, roller: [{ type: { kode: 'DAGL' }, person: { fodselsdato: '1980-01-01', navn: { fornavn: 'Kari', etternavn: 'Nordvik' } }, avregistrert: false }] },
    {
      type: { kode: 'STYR' },
      roller: [
        { type: { kode: 'LEDE' }, person: { fodselsdato: '1975-05-05', navn: { fornavn: 'Old', etternavn: 'Chair' } }, avregistrert: true },
        { type: { kode: 'LEDE' }, person: { fodselsdato: '1970-02-02', navn: { fornavn: 'Per', mellomnavn: 'Ole', etternavn: 'Fjell' } }, avregistrert: false },
        { type: { kode: 'MEDL' }, person: { fodselsdato: '1990-09-09', navn: { fornavn: 'Ola', etternavn: 'Strand' } }, avregistrert: false },
      ],
    },
    { type: { kode: 'REVI' }, roller: [{ type: { kode: 'REVI' }, enhet: { organisasjonsnummer: '812345672', navn: ['FJORD REVISJON AS'] }, avregistrert: false }] },
  ],
};
const BASE: YearEndProfile = { form: 'AS', audited: false, employees: false, vat: false, inventory: true, projects: false, car: false };

describe('organisasjonsnummer', () => {
  it('checks the modulus 11 digit', () => {
    expect(isOrgNumber(ORG)).toBe(true);
    expect(isOrgNumber('812 345 672')).toBe(true);
    expect(isOrgNumber('812345673')).toBe(false);
    expect(isOrgNumber('12345678')).toBe(false);
    expect(isOrgNumber('912345675')).toBe(false); // check digit would be 10
    expect(isOrgNumber('81234567a')).toBe(false);
  });
  it('formats and explains', () => {
    expect(formatOrgNumber(ORG)).toBe('812 345 672');
    expect(orgNumberError('')).toBeNull();
    expect(orgNumberError('1234')).toMatch(/nine digits/);
    expect(orgNumberError('812345673')).toMatch(/isn’t a valid/);
    expect(orgNumberError('812 345 672')).toBeNull();
  });
});

describe('parseRegistry', () => {
  it('keeps the facts Ledger uses, and no birth dates', () => {
    const info = parseRegistry(ENHET, ROLLER, '2026-12-14');
    expect(info).toEqual({
      fetchedOn: '2026-12-14', name: 'NORDVIK SNEKKERI AS', form: 'AS', formLabel: 'Aksjeselskap', vat: true, employees: 4,
      industry: '43.320 Snekkerarbeid', founded: '2015-03-02', lastAccounts: 2025, bankrupt: false, dissolving: false,
      manager: 'Kari Nordvik', chair: 'Per Ole Fjell', auditor: 'FJORD REVISJON AS', accountant: null,
    });
    expect(JSON.stringify(info)).not.toMatch(/19\d\d-\d\d-\d\d|fodsel|Fjordveien/);
  });
  it('copes with missing roles and unregistered employees', () => {
    const info = parseRegistry({ ...ENHET, harRegistrertAntallAnsatte: false, antallAnsatte: undefined, sisteInnsendteAarsregnskap: undefined }, null, '2026-12-14');
    expect(info.employees).toBeNull();
    expect(info.lastAccounts).toBeNull();
    expect(info.manager).toBeNull();
    expect(info.auditor).toBeNull();
  });
  it('reads a stored copy back, and refuses junk', () => {
    const info = parseRegistry(ENHET, ROLLER, '2026-12-14');
    expect(readRegistry(JSON.parse(JSON.stringify(info)))).toEqual(info);
    expect(readRegistry(null)).toBeNull();
    expect(readRegistry({ name: 1 })).toBeNull();
  });
});

describe('lookupRegistry', () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  it('asks for the entity and its roles, sending only the number', async () => {
    const f = vi.fn(async (url: string | URL | Request) => (String(url).endsWith('/roller') ? ok(ROLLER) : ok(ENHET)));
    const info = await lookupRegistry('812 345 672', '2026-12-14', f as typeof fetch);
    expect(info.chair).toBe('Per Ole Fjell');
    expect(f.mock.calls.map((c) => String(c[0]))).toEqual([
      'https://data.brreg.no/enhetsregisteret/api/enheter/812345672',
      'https://data.brreg.no/enhetsregisteret/api/enheter/812345672/roller',
    ]);
  });
  it('still answers when the roles can’t be read', async () => {
    const f = vi.fn(async (url: string | URL | Request) => (String(url).endsWith('/roller') ? new Response('', { status: 500 }) : ok(ENHET)));
    const info = await lookupRegistry(ORG, '2026-12-14', f as typeof fetch);
    expect(info.name).toBe('NORDVIK SNEKKERI AS');
    expect(info.manager).toBeNull();
  });
  it('explains unknown, deleted, invalid and unreachable', async () => {
    const status = (s: number) => vi.fn(async () => new Response('', { status: s })) as unknown as typeof fetch;
    await expect(lookupRegistry(ORG, '2026-12-14', status(404))).rejects.toMatchObject({ kind: 'not-found' });
    await expect(lookupRegistry(ORG, '2026-12-14', status(410))).rejects.toMatchObject({ kind: 'deleted' });
    await expect(lookupRegistry(ORG, '2026-12-14', status(503))).rejects.toMatchObject({ kind: 'failed' });
    await expect(lookupRegistry('123', '2026-12-14', status(200))).rejects.toMatchObject({ kind: 'invalid' });
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(lookupRegistry(ORG, '2026-12-14', down)).rejects.toBeInstanceOf(BrregError);
  });
});

describe('profile from the register', () => {
  const info = parseRegistry(ENHET, ROLLER, '2026-12-14');
  it('takes form, auditor, employees and VAT, and keeps the rest', () => {
    expect(profileFromRegistry(BASE, info)).toEqual({ ...BASE, audited: true, employees: true, vat: true });
    expect(profileFromRegistry(BASE, { ...info, form: 'DA' }).form).toBe('ANS');
    expect(profileFromRegistry(BASE, { ...info, form: 'NUF' }).form).toBe('other');
    expect(profileFromRegistry({ ...BASE, employees: true }, { ...info, employees: null }).employees).toBe(true);
  });
  it('lists the differences in words', () => {
    expect(profileDifferences(BASE, info)).toEqual(['Audited (auditor FJORD REVISJON AS)', 'Employees (4)', 'VAT registered']);
    expect(profileDifferences(profileFromRegistry(BASE, info), info)).toEqual([]);
  });
  it('knows when a year’s accounts are filed', () => {
    expect(accountsFiled(info, 2025)).toBe(true);
    expect(accountsFiled(info, 2026)).toBe(false);
    expect(accountsFiled(null, 2025)).toBe(false);
  });
});

describe('prettyCompanyName', () => {
  it('softens the register’s capitals and keeps company forms', async () => {
    const { prettyCompanyName } = await import('./brreg');
    expect(prettyCompanyName('NORDVIK BIL OG BÅT AS')).toBe('Nordvik Bil og Båt AS');
    expect(prettyCompanyName('FJELL-HANSEN HOLDING ASA')).toBe('Fjell-Hansen Holding ASA');
    expect(prettyCompanyName('Already Nice AS')).toBe('Already Nice AS');
    expect(prettyCompanyName('3D PRINT ØST DA')).toBe('3D Print Øst DA');
  });
});

describe('dismissed suggestions on the facts', () => {
  it('are read defensively and carried over to fresh facts', () => {
    const old = { ...parseRegistry(ENHET, null, '2026-11-01'), dismissed: ['add-vat', 'add-vat', 'Bad Key!', 3] };
    expect(readRegistry(old)!.dismissed).toEqual(['add-vat']);
    expect(readRegistry(parseRegistry(ENHET, null, '2026-11-01'))).not.toHaveProperty('dismissed');
    const fresh = parseRegistry(ENHET, null, '2026-12-14');
    expect(carryDismissed(fresh, old)).toEqual({ ...fresh, dismissed: ['add-vat'] });
    expect(carryDismissed({ ...fresh, dismissed: ['end-vat'] }, null)).toEqual(fresh);
  });
});
