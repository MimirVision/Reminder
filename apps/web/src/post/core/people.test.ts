import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addresses, isWhole, joined, recipients, suggestPeople, type Person } from './people.ts';

const P = (name: string, address: string): Person => ({ name, address });
const WRITTEN = [P('Ola Hansen', 'ola@firma.no'), P('Kari Johansen', 'kj82@online.no'), P('Rørlegger Tor', 'post@tvvs.no'), P('', 'bare@adresse.no')];
const INBOX = [P('Nicole Olsen', 'nicole@x.no'), P('Vipps', 'noreply@vipps.no'), P('Bare Adresse', 'bare@adresse.no'), P('Åse Ærfugl', 'aase@x.no')];
const names = (q: string, taken?: string[]) => suggestPeople(q, [WRITTEN, INBOX], new Set(taken)).map((p) => p.name);

test('people are found by any part of their name, not only by their address', () => {
  assert.deepEqual(names('kari'), ['Kari Johansen']); // her address is kj82@online.no
  assert.deepEqual(names('johan'), ['Kari Johansen']);
  assert.deepEqual(names('ola han'), ['Ola Hansen']);
  assert.deepEqual(names('hansen ola'), ['Ola Hansen']);
  assert.deepEqual(names('rorl'), ['Rørlegger Tor']);
  assert.deepEqual(names('ærf'), ['Åse Ærfugl']);
  assert.deepEqual(names('kj82'), ['Kari Johansen']);
  assert.deepEqual(names('tvvs'), ['Rørlegger Tor']);
});

test('the start of a name comes before the middle of one, and people you write to before the rest', () => {
  assert.deepEqual(names('ol'), ['Ola Hansen', 'Nicole Olsen']);
  assert.deepEqual(names('o'), ['Ola Hansen', 'Nicole Olsen']); // one letter: only where a word starts
  assert.deepEqual(suggestPeople('x', [[P('Ola To', 'ola2@x.no')], [P('Ola En', 'ola1@x.no')]]).length, 0);
  assert.deepEqual(suggestPeople('ola', [[P('Ola To', 'ola2@x.no')], [P('Ola En', 'ola1@x.no')]]).map((p) => p.name), ['Ola To', 'Ola En']);
});

test('a name learnt from one list is used for an address the other knows without one', () => {
  assert.deepEqual(names('bare'), ['Bare Adresse']);
  assert.deepEqual(names('adresse'), ['Bare Adresse']);
});

test('nobody is suggested twice, nor somebody who is in the message already, nor an address nobody reads', () => {
  assert.deepEqual(names('ola', ['ola@firma.no']), []);
  assert.deepEqual(names('vipps'), []);
  assert.deepEqual(names(''), []);
  assert.equal(suggestPeople('a', [Array.from({ length: 50 }, (_, i) => P(`Anna ${i}`, `anna${i}@x.no`))]).length, 6);
});

/** Who is in a field (their address, or what was written in brackets when that is no address) and what is still being typed. */
const apart = (v: string) => { const { list, rest } = recipients(v); return [...list.map((r) => r.address || `[${r.raw}]`), `>${rest}`]; };

test('what is being typed is told from who is there already', () => {
  assert.deepEqual(apart('maja@x.no, ola han'), ['maja@x.no', '>ola han']);
  assert.deepEqual(apart('ola han'), ['>ola han']);
  assert.deepEqual(apart('ola '), ['>ola '], 'the space after a first name stays, or the second one could not be typed');
  assert.deepEqual(apart('maja@x.no ola'), ['maja@x.no', '>ola']);
  assert.deepEqual(apart('maja@x.no;per'), ['maja@x.no', '>per']);
  assert.deepEqual(apart('maja@x.no'), ['>maja@x.no'], 'nobody ends an address but the one who types it');
  assert.deepEqual(apart('maja@x.no, '), ['maja@x.no', '>']);
  assert.deepEqual(apart('maja@x.no\nola@y.no\n'), ['maja@x.no', 'ola@y.no', '>']);
  assert.deepEqual(apart(''), ['>']);
  assert.deepEqual(apart(' ,; , '), ['>']);
});

test('a name that stands with an address is read, also one with a comma in it', () => {
  const { list } = recipients('Maja Berg <Maja@X.no>, "Hansen, Ola" <ola@y.no>; kari@z.no, per, x@y ');
  assert.deepEqual(list.map((r) => [r.name, r.address]), [['Maja Berg', 'maja@x.no'], ['Hansen, Ola', 'ola@y.no'], ['', 'kari@z.no'], ['', ''], ['', '']]);
  assert.deepEqual(list.slice(3).map((r) => r.raw), ['per', 'x@y'], 'what is no address is shown as it was written');
  assert.deepEqual(apart('"Berg, maja@x.no, ola@y.no, '), ['["Berg]', 'maja@x.no', 'ola@y.no', '>'], 'a quote that never ends does not swallow the rest');
});

test('what is shown is exactly who the message goes to', () => {
  for (const v of ['maja@x.no', 'Maja <maja@x.no>, ola@y.no ', 'a@b.no;c@d.no e@f.no\ng@h.no', 'A@B.no, a@b.no, ', 'per, maja@x.no., "x, y" <z@w.no>, ']) {
    const { list, rest } = recipients(v);
    assert.deepEqual([...new Set([...list.map((r) => r.address), ...(isWhole(rest) ? addresses(rest) : [])].filter(Boolean))], addresses(v), v);
    assert.deepEqual(recipients(joined(list.map((r) => r.raw), rest)), { list, rest }, `${v}: put together again it is the same`);
  }
});

test('one whole address is told from half of one', () => {
  for (const v of ['maja@x.no', ' maja.berg+post@mail.firma.co.uk ', 'Maja <maja@x.no>', '<maja@x.no>', 'maja@x.no.']) assert.equal(isWhole(v), true, v);
  for (const v of ['', 'maja', 'maja@', 'maja@x', 'maja@x.', '@x.no', 'maja@x.no ola@y.no', 'maja@@x.no', 'Maja maja@x.no', '<maja@x.no', 'maja@x.no>']) assert.equal(isWhole(v), false, v);
  assert.deepEqual(addresses('skriv til maja@x.no. Eller Ola@Y.no'), ['maja@x.no', 'ola@y.no'], 'the full stop after an address is not part of it');
});

test('a long pasted text and a big address book are handled in no time', () => {
  const t0 = Date.now();
  recipients('a@a '.repeat(50_000)); recipients('a@a@'.repeat(50_000)); recipients('"'.repeat(100_001)); addresses('a@'.repeat(100_000)); suggestPeople('ab '.repeat(50_000), [WRITTEN]);
  suggestPeople('han', [Array.from({ length: 8000 }, (_, i) => P(`Navn Navnesen ${i} Hansen`, `n${i}@x.no`))]);
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
});
