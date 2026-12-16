import { describe, expect, it } from 'vitest';
import { checkTb, docsFor, readAmount, readTb, readTrialBalance, suggestDoc, type TrialBalance } from './trialBalance';
import { accountIn } from './yearEndDocs';
import { newDoc, type DocItem } from './yearEndDocs';

let n = 0;
const doc = (p: Partial<DocItem> & { text: string }): DocItem => ({ ...newDoc(`d${++n}`, { text: p.text, account: p.account ?? null, group: 'Annet', from: p.from ?? 'client' }), ...p });

describe('reading amounts', () => {
  it('reads amounts as Tripletex, Excel and a PDF write them', () => {
    expect(readAmount('245 310,00')).toBe(245310);
    expect(readAmount('-88 200,50')).toBe(-88200.5);
    expect(readAmount('−12 000')).toBe(-12000);
    expect(readAmount('1.234.567,89')).toBe(1234567.89);
    expect(readAmount('1,234,567.89')).toBe(1234567.89);
    expect(readAmount('245310.5')).toBe(245310.5);
    expect(readAmount('(1 200,00)')).toBe(-1200);
    expect(readAmount('1 200,00-')).toBe(-1200);
    expect(readAmount('kr 500')).toBe(500);
    expect(readAmount('0')).toBe(0);
    for (const s of ['', '-', 'Bankinnskudd', '31.12.2026', '2026-12-31', '12 %']) expect(readAmount(s)).toBeNull();
  });
});

describe('reading a saldobalanse', () => {
  it('reads a table copied from Tripletex: the closing balance, balance-sheet accounts with a balance only', () => {
    const r = readTrialBalance([
      'Saldobalanse 31.12.2026',
      'Konto\tNavn\tInngående saldo\tEndring\tUtgående saldo',
      '1500\tKundefordringer\t98 000,00\t-12 500,00\t85 500,00',
      '1920\tBankinnskudd\t120 000,00\t125 310,00\t245 310,00',
      '1950\tSkattetrekkskonto\t30 000,00\t-30 000,00\t0,00',
      '2050\tAnnen egenkapital\t-400 000,00\t0,00\t-400 000,00',
      '2400\tLeverandørgjeld\t-70 000,00\t-18 200,00\t-88 200,00',
      '3000\tSalgsinntekt\t0,00\t-1 250 000,00\t-1 250 000,00',
      'Sum eiendeler\t\t\t\t330 810,00',
    ].join('\n'));
    expect(r.accounts).toEqual([
      { account: '1500', name: 'Kundefordringer', balance: 85500 },
      { account: '1920', name: 'Bankinnskudd', balance: 245310 },
      { account: '2050', name: 'Annen egenkapital', balance: -400000 },
      { account: '2400', name: 'Leverandørgjeld', balance: -88200 },
    ]);
    expect(r).toMatchObject({ read: 6, results: 1, zero: 1 });
  });

  it('takes "1920 Bankinnskudd" in one cell, "Saldo 31.12" as the closing balance, and CSV', () => {
    const r = readTrialBalance('Konto;Saldo 01.01.2026;Saldo 31.12.2026\n"1920 Bankinnskudd";120000;245310,5\n"2220 Lån DNB";-500000;-450000');
    expect(r.accounts).toEqual([
      { account: '1920', name: 'Bankinnskudd', balance: 245310.5 },
      { account: '2220', name: 'Lån DNB', balance: -450000 },
    ]);
  });

  it('without a header uses the last amount, and reads lines of text from a PDF', () => {
    expect(readTrialBalance('1920\tBankinnskudd\t120000\t245310\n1700\tForskuddsbetalt leie\t15000').accounts).toEqual([
      { account: '1700', name: 'Forskuddsbetalt leie', balance: 15000 },
      { account: '1920', name: 'Bankinnskudd', balance: 245310 },
    ]);
    expect(readTrialBalance('1920 Bankinnskudd 120 000,00 125 310,00 245 310,00\n2400 Leverandørgjeld -70 000,00 -18 200,00 -88 200,00\nSum 157 110,00').accounts).toEqual([
      { account: '1920', name: 'Bankinnskudd', balance: 245310 },
      { account: '2400', name: 'Leverandørgjeld', balance: -88200 },
    ]);
  });

  it('reads a markdown table, and finds nothing in text that isn’t one', () => {
    expect(readTrialBalance('| Konto | Kontonavn | UB |\n|---|---|---:|\n| 1460 | Varelager | 64 000,00 |').accounts).toEqual([{ account: '1460', name: 'Varelager', balance: 64000 }]);
    expect(readTrialBalance('Hei, her er saldobalansen.\nMvh').accounts).toEqual([]);
  });

  it('reads a stored one defensively', () => {
    expect(readTb(null)).toBeNull();
    expect(readTb({ on: 'nope', accounts: [] })).toBeNull();
    expect(readTb({
      on: '2027-01-10',
      accounts: [{ account: '1920', name: 'Bank', balance: 10.555 }, { account: '1920', name: 'Twice', balance: 1 }, { account: '19', balance: 1 }, { account: '2400', name: 'Lev', balance: '5' }],
      ok: ['2050', '2050', 'x'],
    })).toEqual({ on: '2027-01-10', accounts: [{ account: '1920', name: 'Bank', balance: 10.56 }], ok: ['2050'] });
  });
});

describe('checked against the document list', () => {
  it('matches an account, a range, a class or the number in the text', () => {
    expect(accountIn('1920', '1920')).toBe(true);
    expect(accountIn('1920–1949', '1930')).toBe(true);
    expect(accountIn('1920–1949', '1950')).toBe(false);
    expect(accountIn('27xx', '2740')).toBe(true);
    expect(accountIn('150x', '1500')).toBe(true);
    expect(accountIn('150x', '1510')).toBe(false);
    expect(accountIn(null, '1920')).toBe(false);
    const items = [doc({ text: 'Avstemming av saldo på konto 1950' }), doc({ text: 'Kontoutskrift per 31.12.2026' }), doc({ text: 'Lån 2220', na: true })];
    expect(docsFor('1950', items).map((d) => d.text)).toEqual(['Avstemming av saldo på konto 1950']);
    expect(docsFor('2026', items)).toEqual([]);
    expect(docsFor('2220', items)).toEqual([]);
  });

  it('sorts each account into documented, needs nothing, or missing', () => {
    const tb: TrialBalance = {
      on: '2027-01-10', ok: ['2050'],
      accounts: [
        { account: '1500', name: 'Kundefordringer', balance: 85500 },
        { account: '1920', name: 'Bankinnskudd', balance: 245310 },
        { account: '2050', name: 'Annen egenkapital', balance: -400000 },
        { account: '2400', name: 'Leverandørgjeld', balance: -88200 },
      ],
    };
    const items = [doc({ text: 'Kontoutskrift for alle bankkontoer', account: '1920–1949' }), doc({ text: 'Kundereskontro', account: '15xx', from: 'me' })];
    const c = checkTb(tb, items);
    expect(c.rows.map((r) => [r.account, r.state, r.docs.length])).toEqual([['1500', 'documented', 1], ['1920', 'documented', 1], ['2050', 'ok', 0], ['2400', 'missing', 0]]);
    expect(c).toMatchObject({ documented: 2, ok: 1, missing: 1, total: 4 });
  });

  it('suggests what documents an account, and who provides it', () => {
    expect(suggestDoc({ account: '1920', name: 'Driftskonto DNB' }, 2026)).toEqual({ from: 'client', text: 'Kontoutskrift per 31.12.2026 for driftskonto DNB' });
    expect(suggestDoc({ account: '1900', name: 'Kontanter' }, 2026)).toEqual({ from: 'client', text: 'Kassetelling per 31.12.2026 (Kontanter)' });
    expect(suggestDoc({ account: '2220', name: 'Lån Sparebanken' }, 2026).from).toBe('client');
    expect(suggestDoc({ account: '1460', name: 'Varelager' }, 2026).text).toMatch(/^Varetelling per 31\.12\.2026/);
    expect(suggestDoc({ account: '2400', name: 'Leverandørgjeld' }, 2026)).toEqual({ from: 'me', text: 'Leverandørreskontro per 31.12.2026, avstemt mot 2400 Leverandørgjeld' });
    expect(suggestDoc({ account: '2770', name: 'Skyldig arbeidsgiveravgift' }, 2026).text).toMatch(/avstemt mot A-meldingene$/);
    expect(suggestDoc({ account: '2740', name: 'Oppgjørskonto merverdiavgift' }, 2026).text).toMatch(/avstemt mot MVA-meldingene$/);
    expect(suggestDoc({ account: '2050', name: 'Annen egenkapital' }, 2026).text).toBe('Avstemming av annen egenkapital per 31.12.2026');
    expect(suggestDoc({ account: '2220', name: 'DNB lån' }, 2026).text).toBe('Årsoppgave eller saldobekreftelse per 31.12.2026 for DNB lån');
    expect(suggestDoc({ account: '2960', name: '' }, 2026)).toEqual({ from: 'me', text: 'Spesifikasjon av 2960 konto 2960 per 31.12.2026' });
  });
});
