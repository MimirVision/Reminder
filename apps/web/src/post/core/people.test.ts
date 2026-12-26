import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestPeople, typing, type Person } from './people.ts';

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

test('what is being typed is told from who is there already', () => {
  assert.deepEqual(typing('maja@x.no, ola han'), { before: 'maja@x.no, ', typed: 'ola han' });
  assert.deepEqual(typing('ola han'), { before: '', typed: 'ola han' });
  assert.deepEqual(typing('maja@x.no ola'), { before: 'maja@x.no ', typed: 'ola' });
  assert.deepEqual(typing('maja@x.no;per'), { before: 'maja@x.no;', typed: 'per' });
  assert.deepEqual(typing('maja@x.no'), { before: '', typed: 'maja@x.no' });
  assert.deepEqual(typing('maja@x.no, '), { before: 'maja@x.no, ', typed: '' });
  assert.deepEqual(typing(''), { before: '', typed: '' });
});

test('a long pasted text and a big address book are handled in no time', () => {
  const t0 = Date.now();
  typing('a@a '.repeat(50_000)); suggestPeople('ab '.repeat(50_000), [WRITTEN]);
  suggestPeople('han', [Array.from({ length: 8000 }, (_, i) => P(`Navn Navnesen ${i} Hansen`, `n${i}@x.no`))]);
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
});
