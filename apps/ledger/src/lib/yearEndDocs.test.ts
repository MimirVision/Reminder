import { describe, expect, it } from 'vitest';
import {
  assistantPrompt, defaultDocsDue, DEFAULT_PROMPT, docsDue, promptToKeep, YEAR_MARK,
  addDocs, carryOver, docsSummary, groupDocs, guessGroup, matchDocs, newDoc, parseDocList, readDocs, replaceDocs, seasonDocItems, standardDocs, type DocItem,
} from './yearEndDocs';
import type { YearEndProfile } from './yearEnd';

const AS: YearEndProfile = { form: 'AS', audited: false, employees: true, vat: true, inventory: false, projects: false, car: false };
const ENK: YearEndProfile = { form: 'ENK', audited: false, employees: false, vat: false, inventory: false, projects: false, car: true };
let n = 0;
const id = () => `d${++n}`;
const doc = (p: Partial<DocItem> & { text: string }): DocItem => ({ ...newDoc(id(), { text: p.text, account: p.account ?? null, group: p.group ?? 'Annet', from: p.from ?? 'client' }), ...p });

describe('the standard list', () => {
  it('follows the profile', () => {
    const as = standardDocs({ ...AS, inventory: true }, 2026);
    const texts = as.map((d) => d.text).join('\n');
    expect(texts).toMatch(/Kontoutskrift eller saldobekreftelse for alle bankkontoer per 31\.12\.2026/);
    expect(texts).toMatch(/Varetelling per 31\.12\.2026/);
    expect(texts).toMatch(/A-meldingene for 2026/);
    expect(texts).toMatch(/MVA-meldingene for 2026/);
    expect(texts).toMatch(/generalforsamling i 2026/);
    expect(texts).not.toMatch(/Private uttak/);
    expect(as.find((d) => d.key === 'withholding')).toMatchObject({ account: '2600', group: 'Lønn og A-melding', from: 'me' });
    expect(new Set(as.map((d) => d.key)).size).toBe(as.length);

    const enk = standardDocs(ENK, 2026).map((d) => d.text).join('\n');
    expect(enk).toMatch(/Private uttak og innskudd i 2026/);
    expect(enk).toMatch(/Kjørebok/);
    expect(enk).not.toMatch(/A-meldingene|MVA-meldingene|aksjonærer|skattetrekkskontoen/);
  });
});

describe('reading a pasted list', () => {
  it('reads bullets under headings, with accounts and who provides it', () => {
    const list = parseDocList([
      'Her er en oversikt over dokumentasjonen du trenger for årsoppgjøret 2026 for selskapet:',
      '',
      '## Bank og kontanter',
      '- **1920 Bankinnskudd**: kontoutskrift per 31.12.2026 (kunde)',
      '- 1950 Skattetrekkskonto – saldobekreftelse',
      '',
      '**Kundefordringer**',
      '* Kundereskontro per 31.12 avstemt mot 1500 (regnskapsfører)',
      '* Vurdering av tap på fordringer (konto 1580)',
      '',
      'Merverdiavgift:',
      '1. Avstemming av MVA-meldinger mot hovedbok (27xx)',
      '2. Oppgjørskonto MVA 2740',
      '',
      'Gi beskjed om du trenger mer.',
    ].join('\n'));
    expect(list).toEqual([
      { text: 'Bankinnskudd: kontoutskrift per 31.12.2026', account: '1920', group: 'Bank og kontanter', from: 'client', note: '' },
      { text: 'Skattetrekkskonto – saldobekreftelse', account: '1950', group: 'Bank og kontanter', from: null, note: '' },
      { text: 'Kundereskontro per 31.12 avstemt mot 1500', account: null, group: 'Kundefordringer', from: 'me', note: '' },
      { text: 'Vurdering av tap på fordringer', account: '1580', group: 'Kundefordringer', from: null, note: '' },
      { text: 'Avstemming av MVA-meldinger mot hovedbok', account: '27xx', group: 'Merverdiavgift', from: 'me', note: '' },
      { text: 'Oppgjørskonto MVA 2740', account: null, group: 'Merverdiavgift', from: null, note: '' },
    ]);
  });

  it('takes a numbered heading with items indented under it, its account, and its name so two accounts’ documents stay apart', () => {
    const list = parseDocList([
      '1. **Konto 1920 – Bankinnskudd**',
      '   - Kontoutskrift per 31.12',
      '   - Bekreftelse på renter',
      '2. Lån (2220)',
      '   - Årsoppgave fra banken',
    ].join('\n'));
    expect(list.map((d) => [d.group, d.account, d.text])).toEqual([
      ['Bankinnskudd', '1920', 'Bankinnskudd: Kontoutskrift per 31.12'],
      ['Bankinnskudd', '1920', 'Bankinnskudd: Bekreftelse på renter'],
      ['Lån', '2220', 'Lån: Årsoppgave fra banken'],
    ]);
  });

  it('reads a markdown table with a header, using the name, balance and who columns', () => {
    const list = parseDocList([
      'Dokumentasjon per konto:',
      '',
      '| Konto | Kontonavn | Saldo | Dokumentasjon | Hvem | Område |',
      '|------:|-----------|------:|---------------|------|--------|',
      '| 1920 | Bankinnskudd | 245 310,00 | Kontoutskrift per 31.12 | Kunde | Bank |',
      '| 2400 | Leverandørgjeld | -88 200,00 | Leverandørreskontro avstemt | Regnskapsfører | Gjeld |',
      '| 2740 | Oppgjørskonto MVA | -12 000,00 | Avstemt mot 6. termin | Regnskapsfører | MVA |',
    ].join('\n'));
    expect(list).toEqual([
      { text: 'Bankinnskudd: Kontoutskrift per 31.12', account: '1920', group: 'Bank', from: 'client', note: 'Saldo 245 310,00' },
      { text: 'Leverandørgjeld: Leverandørreskontro avstemt', account: '2400', group: 'Gjeld', from: 'me', note: 'Saldo -88 200,00' },
      { text: 'Oppgjørskonto MVA: Avstemt mot 6. termin', account: '2740', group: 'MVA', from: 'me', note: 'Saldo -12 000,00' },
    ]);
  });

  it('reads cells copied from a spreadsheet, with or without a header', () => {
    expect(parseDocList('Konto\tDokument\n1500\tKundereskontro\n1700\tForskuddsbetalte kostnader')).toEqual([
      { text: 'Kundereskontro', account: '1500', group: null, from: null, note: '' },
      { text: 'Forskuddsbetalte kostnader', account: '1700', group: null, from: null, note: '' },
    ]);
    expect(parseDocList('1920\tKontoutskrift alle bankkontoer\n2600\tSkattetrekk avstemt').map((d) => [d.account, d.text])).toEqual([
      ['1920', 'Kontoutskrift alle bankkontoer'], ['2600', 'Skattetrekk avstemt'],
    ]);
  });

  it('takes plain lines as items when there is no list around them', () => {
    expect(parseDocList('Kontoutskrifter\nÅrsoppgave lån\n\nKontoutskrifter').map((d) => d.text)).toEqual(['Kontoutskrifter', 'Årsoppgave lån']);
    expect(parseDocList('1920 Bank: kontoutskrift\nSaldobalanse').map((d) => [d.account, d.text])).toEqual([['1920', 'Bank: kontoutskrift'], [null, 'Saldobalanse']]);
  });

  it('leaves out an introduction and keeps an account mentioned in a sentence in the text', () => {
    const list = parseDocList('Her er listen:\n- Avstemming av saldo på konto 1920\n- [ ] Varetelling (kunden må telle)');
    expect(list).toEqual([
      { text: 'Avstemming av saldo på konto 1920', account: '1920', group: null, from: 'me', note: '' },
      { text: 'Varetelling (kunden må telle)', account: null, group: null, from: 'client', note: '' },
    ]);
  });
});

describe('a list of what to ask the client for', () => {
  it('reads the answer to Ledger’s question as it is asked for: one request a line, account first', () => {
    const answer = [
      '- 1920 Kontoutskrift per 31.12.2026',
      '- 1950 Kontoutskrift for skattetrekkskontoen per 31.12.2026',
      '- 2220 Årsoppgave for lånet i DNB',
      '- 1460 Varetelling per 31.12.2026 med antall og innkjøpspris',
      '- 6300 Bilag som mangler vedlegg: husleie for oktober og november',
      '- Protokoll fra generalforsamlingen',
    ].join('\n');
    expect(parseDocList(answer).map((d) => [d.account, d.text, d.from])).toEqual([
      ['1920', 'Kontoutskrift per 31.12.2026', null],
      ['1950', 'Kontoutskrift for skattetrekkskontoen per 31.12.2026', null],
      ['2220', 'Årsoppgave for lånet i DNB', null],
      ['1460', 'Varetelling per 31.12.2026 med antall og innkjøpspris', null],
      ['6300', 'Bilag som mangler vedlegg: husleie for oktober og november', null],
      [null, 'Protokoll fra generalforsamlingen', null],
    ]);
  });

  it('keeps the request, and moves a balance or why it is needed to the note', () => {
    const list = parseDocList([
      'Her er dokumentasjonen du bør be kunden om:',
      '',
      '1. **Bankinnskudd (1920):** Be kunden om å sende kontoutskrift per 31.12.2026 (saldo kr 245 310,00).',
      '2. Saldobekreftelse for lånet (konto 2220) – for å bekrefte restgjelden.',
      '3. Etterspør varetelling per 31.12, saldo 118 400',
      '4. Leasingavtale for bilen. Dette trengs for å vurdere om leasingen skal balanseføres.',
      '5. Kvitteringer for reiser i desember, f.eks. fly og hotell.',
      '',
      '**Merknader:**',
      '- Saldoene er hentet fra hovedboken per i dag.',
      '',
      'Gi beskjed hvis du vil at jeg lager en e-post til kunden.',
    ].join('\n'));
    expect(list.map(({ text, account, from, note }) => ({ text, account, from, note }))).toEqual([
      { text: 'Bankinnskudd: kontoutskrift per 31.12.2026', account: '1920', from: 'client', note: 'Saldo kr 245 310,00' },
      { text: 'Saldobekreftelse for lånet', account: '2220', from: null, note: 'For å bekrefte restgjelden' },
      { text: 'Varetelling per 31.12', account: null, from: 'client', note: 'Saldo 118 400' },
      { text: 'Leasingavtale for bilen', account: null, from: null, note: 'Dette trengs for å vurdere om leasingen skal balanseføres' },
      { text: 'Kvitteringer for reiser i desember, f.eks. fly og hotell', account: null, from: null, note: '' },
    ]);
  });

  it('tells your own work from what the client sends, unless the line says who', () => {
    const who = (line: string) => parseDocList(`- ${line}`)[0]?.from;
    expect(who('Avstem bankkontoen mot kontoutskriften')).toBe('me');
    expect(who('Bokfør avskrivninger for 2026')).toBe('me');
    expect(who('Kontroller at MVA er riktig')).toBe('me');
    expect(who('Kundereskontro avstemt mot hovedboken')).toBe('me');
    expect(who('Skattekontoen fra Altinn')).toBe('me');
    expect(who('Saldobalanse fra Tripletex')).toBe('me');
    expect(who('Kjørebok for 2026')).toBe(null);
    expect(who('Registreringsbevis for nye biler')).toBe(null);
    expect(who('Vurdering av tap på kundefordringer')).toBe(null);
    expect(who('Avstemming av kassen (kunden)')).toBe('client');
    expect(who('Be kunden om å avstemme kassen')).toBe('client');
  });

  it('takes an account in brackets anywhere, but not a year', () => {
    expect(parseDocList('- Lån fra Sparebanken (2220): årsoppgave').map((d) => [d.account, d.text])).toEqual([['2220', 'Lån fra Sparebanken: årsoppgave']]);
    expect(parseDocList('- Fakturaer for driftsmidler (2026)').map((d) => [d.account, d.text])).toEqual([[null, 'Fakturaer for driftsmidler (2026)']]);
  });
});

describe('the question for Tripletex’s assistant', () => {
  it('asks for what the client must send, as a list, and holds nothing but the year', () => {
    const q = assistantPrompt(2026);
    expect(q).toContain('årsoppgjøret for 2026');
    expect(q).toContain('be kunden om');
    expect(q).toContain('én linje per dokument');
    expect(q).toContain('Ikke ta med noe jeg kan hente, avstemme eller beregne selv');
    expect(q).not.toContain(YEAR_MARK);
    expect(q).toBe(DEFAULT_PROMPT.replaceAll(YEAR_MARK, '2026'));
  });

  it('uses your own question, kept with the year as {år} so it works next year', () => {
    const mine = promptToKeep('Lag en liste for 2026 over det kunden må sende, per 31.12.2026.\r\n', 2026);
    expect(mine).toBe('Lag en liste for {år} over det kunden må sende, per 31.12.{år}.');
    expect(assistantPrompt(2027, mine)).toBe('Lag en liste for 2027 over det kunden må sende, per 31.12.2027.');
    expect(promptToKeep(assistantPrompt(2026), 2026)).toBe('');
    expect(assistantPrompt(2026, '   ')).toBe(assistantPrompt(2026));
  });
});

describe('a list over time', () => {
  it('adds only what is not on the list yet', () => {
    const list = [doc({ text: 'Kontoutskrift per 31.12.2026', key: 'bank' })];
    const { list: next, added } = addDocs(list, [doc({ text: 'kontoutskrift' }), doc({ text: 'Other text', key: 'bank' }), doc({ text: 'Årsoppgave lån' })]);
    expect(added).toBe(1);
    expect(next.map((d) => d.text)).toEqual(['Kontoutskrift per 31.12.2026', 'Årsoppgave lån']);
  });

  it('pairs a new list with the old one: the same wording first, then the same account, then one in a range, by the same party, each once', () => {
    const list = [
      doc({ text: 'Kontoutskrift eller saldobekreftelse for alle bankkontoer per 31.12.2026', account: '1920–1949', key: 'bank' }),
      doc({ text: 'Kundereskontro (åpne poster) per 31.12.2026', account: '1500', from: 'me', key: 'ar' }),
      doc({ text: 'Oppgjørskonto for MVA per 31.12.2026', account: '2740', from: 'me' }),
      doc({ text: 'MVA-meldingene avstemt', account: '27xx', from: 'me' }),
      doc({ text: 'Protokoll fra generalforsamlingen' }),
    ];
    const m = matchDocs(list, [
      { text: 'Kontoutskrift for driftskontoen', account: '1920', from: 'client' },
      { text: 'Kontoutskrift for sparekontoen', account: '1930', from: 'client' },
      { text: 'Kundeliste med åpne poster', account: '1500', from: 'client' },
      { text: 'MVA avstemming', account: '27xx', from: 'me' },
      { text: 'Avstemming av oppgjørskonto', account: '2740', from: 'me' },
      { text: 'protokoll fra generalforsamlingen.', account: null, from: 'client' },
    ]);
    expect(m.map((x) => x && [x.how, x.item.text.slice(0, 20)])).toEqual([
      ['account', 'Kontoutskrift eller '],
      null, // the bank item is taken by the first statement
      null, // the client's list of open items is not your own reconciliation
      ['account', 'MVA-meldingene avste'], // the same class, exactly, before 2740 within it
      ['account', 'Oppgjørskonto for MV'],
      ['same', 'Protokoll fra genera'],
    ]);
  });

  it('makes the list over as the new one, keeping what was received or asked for, and only the leftovers chosen', () => {
    const bank = doc({ text: 'Kontoutskrift for alle bankkontoer', account: '1920–1949', key: 'bank', done: true, doneOn: '2026-12-10', requestedOn: '2026-12-01', note: 'DNB' });
    const minutes = doc({ text: 'Protokoll', requestedOn: '2026-12-01' });
    const stock = doc({ text: 'Varetelling', done: true, doneOn: '2026-12-12' });
    const loans = doc({ text: 'Årsoppgave for lån' });
    const incoming = [doc({ text: 'Kontoutskrift DNB 1920', account: '1920' }), doc({ text: 'Reiseregninger', note: 'desember' })];
    const next = replaceDocs([bank, minutes, stock, loans], [{ d: incoming[0], was: bank.id }, { d: incoming[1], was: null }], new Set([stock.id]));
    expect(next.map((d) => [d.id, d.text, d.done, d.doneOn, d.requestedOn, d.note, d.key])).toEqual([
      [bank.id, 'Kontoutskrift DNB 1920', true, '2026-12-10', '2026-12-01', 'DNB', 'bank'],
      [incoming[1].id, 'Reiseregninger', false, null, null, 'desember', undefined],
      [stock.id, 'Varetelling', true, '2026-12-12', null, '', undefined],
    ]);
    // An item that is gone from the list stands for nothing.
    expect(replaceDocs([loans], [{ d: incoming[1], was: 'gone' }], new Set()).map((d) => d.id)).toEqual([incoming[1].id]);
  });

  it('carries last year over with the years moved on, nothing ticked, and not-applicable kept', () => {
    const prev = [
      doc({ text: 'Kontoutskrift per 31.12.2025', account: '1920', done: true, doneOn: '2026-01-10', requestedOn: '2025-12-01', note: 'kom sent' }),
      doc({ text: 'Kjørebok 2025', na: true }),
    ];
    const next = carryOver(prev, 2025, 2026, id);
    expect(next.map((d) => [d.text, d.account, d.done, d.na, d.requestedOn, d.note])).toEqual([
      ['Kontoutskrift per 31.12.2026', '1920', false, false, null, ''],
      ['Kjørebok 2026', null, false, true, null, ''],
    ]);
    expect(next[0].id).not.toBe(prev[0].id);
  });

  it('shows a list kept among the client documents, until it moves into the season', () => {
    const clientDocs = [
      { id: 'a', text: 'Kontoutskrifter for alle bankkontoer per 31.12.2026', received: true, receivedOn: '2027-01-05', requestedOn: '2026-12-01' },
      { id: 'b', text: 'Årsoppgaver for lån', received: false, requestedOn: '2026-12-01' },
      { id: 'c', text: 'Not this season', received: false },
    ];
    const items = seasonDocItems({ docs: [], docIds: ['a', 'b'] }, clientDocs);
    expect(items.map((d) => [d.id, d.group, d.done, d.doneOn, d.requestedOn])).toEqual([
      ['a', 'Bank og kontanter', true, '2027-01-05', '2026-12-01'],
      ['b', 'Lån og finansiering', false, null, '2026-12-01'],
    ]);
    // Once moved, the season's own copy counts and the old one isn't shown twice.
    const moved = [{ ...items[0], note: 'moved' }];
    expect(seasonDocItems({ docs: moved, docIds: ['a', 'b'] }, clientDocs).map((d) => d.id)).toEqual(['a', 'b']);
    expect(seasonDocItems({ docs: moved, docIds: [] }, clientDocs).map((d) => d.id)).toEqual(['a']);
  });

  it('sums up what is in, what is awaited and for how long', () => {
    const items = [
      doc({ text: 'a', requestedOn: '2027-01-02' }),
      doc({ text: 'b', requestedOn: '2027-01-02', remindedOn: '2027-01-12' }),
      doc({ text: 'c', done: true, doneOn: '2027-01-05', requestedOn: '2027-01-02' }),
      doc({ text: 'd' }),
      doc({ text: 'e', from: 'me' }),
      doc({ text: 'f', from: 'me', done: true }),
      doc({ text: 'g', na: true }),
    ];
    expect(docsSummary(items, '2027-01-20')).toEqual({
      total: 6, done: 2, open: 4, na: 1,
      client: { total: 4, done: 1, requested: 3, notAsked: 1 },
      mine: { total: 2, done: 1 },
      waitingDays: 18, sinceAsked: 8,
    });
  });

  it('reads a stored list defensively', () => {
    const read = readDocs([
      { id: 'x', text: '  Kontoutskrift ', account: '1920', group: 'Bank og kontanter', from: 'me', done: true, doneOn: '2027-01-05', na: true },
      { id: 'x', text: 'duplicate id' },
      { id: 'y', text: '' },
      { text: 'no id' },
      'junk',
      { id: 'z', text: 'Lån', from: 'someone', requestedOn: 'soon' },
    ]);
    expect(read).toEqual([
      { id: 'x', text: 'Kontoutskrift', account: '1920', group: 'Bank og kontanter', from: 'me', done: true, na: false, requestedOn: null, remindedOn: null, doneOn: '2027-01-05', note: '' },
      { id: 'z', text: 'Lån', account: null, group: 'Annet', from: 'client', done: false, na: false, requestedOn: null, remindedOn: null, doneOn: null, note: '' },
    ]);
  });

  it('orders areas as the balance sheet, then pasted headings, then Annet', () => {
    const groups = groupDocs([
      doc({ text: 'x', group: 'Annet' }), doc({ text: 'y', group: 'Egne' }), doc({ text: 'z', group: 'Leverandørgjeld' }),
      doc({ text: 'b2', group: 'Bank og kontanter', account: '1950' }), doc({ text: 'b1', group: 'Bank og kontanter', account: '1920' }),
    ]).map((g) => [g.group, g.items.map((d) => d.text).join(',')]);
    expect(groups).toEqual([['Bank og kontanter', 'b1,b2'], ['Leverandørgjeld', 'z'], ['Egne', 'y'], ['Annet', 'x']]);
    expect(guessGroup('Something', '2740')).toBe('Merverdiavgift');
    expect(guessGroup('Varetelling')).toBe('Varelager og prosjekter');
  });
});

describe('when the documents are due', () => {
  it('gives two weeks, counted from 1 January when asked before the year ends', () => {
    expect(defaultDocsDue('2027-01-05', 2026)).toBe('2027-01-19');
    expect(defaultDocsDue('2026-12-16', 2026)).toBe('2027-01-15');
    expect(defaultDocsDue('2026-11-20', 2026, 21)).toBe('2027-01-22');
  });

  it('is the date given, else days after the last ask, and only while something is missing', () => {
    const items = [doc({ text: 'Bank', requestedOn: '2027-01-04' }), doc({ text: 'Lån', requestedOn: '2027-01-04', remindedOn: '2027-01-10' }), doc({ text: 'Mine', from: 'me' })];
    expect(docsDue(items, null, '2027-01-20', 2026)).toEqual({ date: '2027-01-24', given: false, daysLeft: 4, overdue: false, missing: 2, asked: true });
    expect(docsDue(items, '2027-01-15', '2027-01-20', 2026)).toMatchObject({ date: '2027-01-15', given: true, daysLeft: -5, overdue: true });
    // A date set by hand before asking counts too; with no date and nothing asked there is none.
    expect(docsDue([doc({ text: 'Bank' })], '2027-01-31', '2027-01-20', 2026)).toMatchObject({ daysLeft: 11, asked: false });
    expect(docsDue([doc({ text: 'Bank' })], null, '2027-01-20', 2026)).toBeNull();
    // Everything in (or not needed): nothing is due.
    expect(docsDue([doc({ text: 'Bank', done: true }), doc({ text: 'Lån', na: true })], '2027-01-15', '2027-01-20', 2026)).toBeNull();
  });
});

