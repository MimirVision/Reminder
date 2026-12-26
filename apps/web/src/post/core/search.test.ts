import test from 'node:test';
import assert from 'node:assert/strict';
import { belongs, fold, outlookQuery, parseQuery, search } from './search.ts';
import type { Mail } from './types.ts';

const m = (o: Partial<Mail>): Mail => ({ key: `a|${o.id ?? 'x'}`, account: 'a@o.no', id: 'x', conversationId: 'c', received: '2026-10-01T10:00:00Z', subject: '', fromName: '', fromAddress: 'x@y.no', preview: '', isRead: true, flagged: false, hasAttachments: false, folder: 'inbox', kind: 'person', why: [], ...o });

test('folds Nordic letters and accents', () => {
  assert.equal(fold('Østlandet Åse Ærlig Café'), 'ostlandet ase aerlig cafe');
});

test('parses operators and keeps the rest as words', () => {
  const q = parseQuery('from:Anna is:unread has:attachment in:promotions account:work Møte');
  assert.deepEqual(q, { words: ['mote'], from: ['anna'], unread: true, flagged: false, attachment: true, account: 'work', kind: 'promo', subject: [], read: false, after: null, before: null });
});

test('in: takes the tab names, and the older names still work', () => {
  assert.equal(parseQuery('in:primary').kind, 'person');
  assert.equal(parseQuery('in:transactions').kind, 'transaction');
  assert.equal(parseQuery('in:updates').kind, 'update');
  assert.equal(parseQuery('in:newsletters').kind, 'update');
  assert.equal(parseQuery('in:receipts').kind, 'transaction');
  assert.deepEqual(parseQuery('in:nonsense').words, ['in:nonsense']);
  assert.deepEqual(search([m({ id: '1', kind: 'promo', subject: 'tilbud' }), m({ id: '2', kind: 'person', subject: 'tilbud' })], 'in:promotions tilbud').map((x) => x.id), ['1']);
});

test('"from:" alone is just a word, not a broken filter', () => {
  assert.deepEqual(parseQuery('from:').words, ['from:']);
});

test('finds Østlandet with "ostlandet", in subject, sender or preview', () => {
  const all = [m({ id: '1', subject: 'Tur i Østlandet' }), m({ id: '2', preview: 'ostlandet er fint' }), m({ id: '3', subject: 'Annet' })];
  assert.deepEqual(search(all, 'ostlandet').map((x) => x.id).sort(), ['1', '2']);
});

test('subject hits rank above preview hits; ties go newest first', () => {
  const all = [
    m({ id: 'p', preview: 'faktura', received: '2026-10-03T00:00:00Z' }),
    m({ id: 's1', subject: 'Faktura', received: '2026-10-01T00:00:00Z' }),
    m({ id: 's2', subject: 'Faktura 2', received: '2026-10-02T00:00:00Z' }),
  ];
  assert.deepEqual(search(all, 'faktura').map((x) => x.id), ['s2', 's1', 'p']);
});

test('filters combine', () => {
  const all = [m({ id: '1', isRead: false, hasAttachments: true, fromName: 'Anna' }), m({ id: '2', isRead: false, fromName: 'Anna' }), m({ id: '3', hasAttachments: true, fromName: 'Anna' })];
  assert.deepEqual(search(all, 'from:anna is:unread has:attachment').map((x) => x.id), ['1']);
});

test('account filter accepts the address or the label', () => {
  const all = [m({ id: '1', account: 'a@o.no' }), m({ id: '2', account: 'w@f.no' })];
  assert.deepEqual(search(all, 'account:work', { 'w@f.no': 'Work' }).map((x) => x.id), ['2']);
  assert.deepEqual(search(all, 'account:a@o.no').map((x) => x.id), ['1']);
});

test('an empty query shows nothing instead of everything', () => {
  assert.deepEqual(search([m({})], '   '), []);
});

test('date and subject filters', async () => {
  const { parseWhen, parseQuery: pq, matches: mt } = await import('./search.ts');
  assert.equal(parseWhen('2026-10'), '2026-10-01T00:00:00.000Z');
  assert.equal(parseWhen('7d', new Date('2026-11-11T12:00:00Z')), '2026-11-04T00:00:00.000Z');
  assert.equal(parseWhen('x'), null);
  const q = pq('subject:faktura after:2026-10 elkjop');
  assert.deepEqual(q.subject, ['faktura']); assert.equal(q.after, '2026-10-01T00:00:00.000Z');
  const m = { subject: 'Faktura 12', received: '2026-10-05T10:00:00Z', fromName: 'Elkjøp', fromAddress: 'a@b.no', preview: '', isRead: true, flagged: false, hasAttachments: false, kind: 'person', account: 'x' } as never;
  assert.equal(mt(m, q), true);
  assert.equal(mt(m, pq('before:2026-10')), false);
  assert.equal(mt(m, pq('is:unread')), false);
});

test('a phrase in quotes is searched as written, and an operator can take a quoted value', () => {
  const q = parseQuery('"stor regning" from:"anna larsen" is:unread');
  assert.deepEqual(q.words, ['stor regning']);
  assert.deepEqual(q.from, ['anna larsen']);
  assert.equal(q.unread, true);
  const all = [m({ id: '1', subject: 'Din stor regning er klar', fromName: 'Anna Larsen' }), m({ id: '2', subject: 'Regning, stor', fromName: 'Anna Larsen' }), m({ id: '3', subject: 'stor regning', fromName: 'Ola Hansen' })];
  assert.deepEqual(search(all, '"stor regning"').map((x) => x.id).sort(), ['1', '3']);
  assert.deepEqual(search(all, 'from:"anna larsen" "stor regning"').map((x) => x.id), ['1']);
});

test('a lone or empty quote never makes a search find nothing', () => {
  assert.deepEqual(parseQuery('"stor').words, ['stor']);
  assert.deepEqual(parseQuery('stor" regning').words, ['stor', 'regning']);
  assert.deepEqual(parseQuery('"" faktura').words, ['faktura']);
});

test('what Outlook is asked, in its own words', () => {
  const ask = (t: string) => outlookQuery(t).query;
  assert.equal(ask('Østlandet faktura'), 'Østlandet* AND faktura*', 'a word finds what starts with it, so a half-typed one works');
  assert.equal(ask('"stor regning" oktober'), '"stor regning" AND oktober*');
  assert.equal(ask('from:anna subject:"din regning"'), 'from:anna* AND subject:"din regning"');
  assert.equal(ask('from:"anna larsen" møte'), 'from:"anna larsen" AND møte*');
  assert.equal(ask('from:ola@firma.no'), 'from:ola@firma.no', 'an address stays as it is');
  assert.equal(ask('has:attachment kontrakt'), 'kontrakt* AND hasAttachments:true');
  assert.equal(ask('after:2026-10-05 before:2026-11'), 'received>=2026-10-04 AND received<=2026-11-02', 'a day to spare on either side');
  assert.equal(ask('is:unread in:promotions account:work tilbud'), 'tilbud*', 'what Outlook has no word for is left out');
  assert.equal(ask('is:unread in:primary'), '');
  assert.equal(ask('   '), '');
});

test('nothing typed can mean something else to Outlook than the words it is', () => {
  const ask = (t: string) => outlookQuery(t).query;
  assert.equal(ask('-faktura'), 'faktura*', 'not "without faktura"');
  assert.equal(ask('katt OR hund'), 'katt* AND or AND hund*');
  assert.equal(ask('a) (b* {c'), 'a AND b AND c');
  assert.equal(ask('kl:12'), '"kl 12"', 'an unknown name before a colon is no field');
  assert.equal(ask('C++ 50% a&b, 🎉'), 'C AND 50* AND "a b"', 'signs that belong to no word are left out');
  assert.equal(ask("wi-fi o'brien v2.1 #42"), "wi-fi AND o'brien AND v2.1 AND 42*", 'and those inside one stay');
  assert.equal(ask('"faktura'), 'faktura*', 'a quote that is not closed yet');
  assert.equal(ask('\\ " : -'), '');
  assert.ok(ask('ord '.repeat(5000)).length < 200, 'a pasted text is cut short');
  for (const t of ['a"b\\c', 'from:"x', 'subject:")', '((((', '"""', 'from:-', '***', 'http://x.no/y?z=1', 'from:"a" OR subject:*']) {
    assert.ok(!/[\\(){}]|:.*:/.test(ask(t).replace(/ AND \w+:/g, ' ')), `${t} → ${ask(t)}`);
    assert.equal((ask(t).match(/"/g)?.length ?? 0) % 2, 0, `${t} → ${ask(t)}`);
  }
});

test('the plain words are there for when Outlook will not take the rest', () => {
  assert.equal(outlookQuery('Østlandet faktura').plain, 'Østlandet faktura');
  assert.equal(outlookQuery('"stor regning" after:2026-10 is:unread in:primary').plain, 'stor regning');
  assert.equal(outlookQuery('from:anna after:30d').plain, 'anna');
  assert.equal(outlookQuery('subject:"din regning"').plain, 'din regning');
  assert.equal(outlookQuery('is:unread has:attachment').plain, '');
});

test('a search says which parts of the language it uses', () => {
  const uses = (t: string) => outlookQuery(t).uses.sort();
  assert.deepEqual(uses('faktura is:unread'), ['*'], 'what Outlook is not asked about is no part of it');
  assert.deepEqual(uses('from:anna "din regning"'), [' AND ', '"', '*', 'from:']);
  assert.deepEqual(uses('subject:faktura has:attachment'), [' AND ', '*', 'hasAttachments:', 'subject:']);
  assert.deepEqual(uses('faktura after:2026-10 before:2026-11'), [' AND ', '*', 'received<=', 'received>=']);
  assert.deepEqual([uses('ola@firma.no'), uses('')], [[], []], 'an address is a plain word');
});

test('an answer from Outlook is trusted for the words, and checked for the rest', () => {
  const found = m({ subject: 'Møte', preview: 'Hei', fromName: 'Anna Larsen', received: '2026-10-05T10:00:00Z' });
  assert.equal(belongs(found, parseQuery('strømavtale')), true, 'the word stands further down in the message, which is not here');
  assert.equal(belongs(found, parseQuery('strømavtale from:per')), false);
  assert.equal(belongs(found, parseQuery('strømavtale after:2026-10-06')), false);
});
