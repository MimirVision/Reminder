import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addRecent, cleanSearch, parseRecent, RECENT_MAX } from './recent.ts';

test('a search is kept with its spaces squeezed, and a one-letter search is not kept at all', () => {
  assert.equal(cleanSearch('  from:anna   faktura '), 'from:anna faktura');
  assert.deepEqual(addRecent([], 'a'), []);
  assert.deepEqual(addRecent([], '   '), []);
  assert.equal(cleanSearch('x'.repeat(300)).length, 120);
});

test('the newest search is first, and the same one typed in other capitals moves up instead of repeating', () => {
  let l: string[] = [];
  l = addRecent(l, 'faktura'); l = addRecent(l, 'from:anna'); l = addRecent(l, 'FAKTURA');
  assert.deepEqual(l, ['FAKTURA', 'from:anna']);
});

test('only the last eight are kept', () => {
  let l: string[] = [];
  for (let i = 0; i < 12; i++) l = addRecent(l, `søk ${i}`);
  assert.equal(l.length, RECENT_MAX);
  assert.equal(l[0], 'søk 11');
  assert.equal(l[RECENT_MAX - 1], 'søk 4');
});

test('a saved list is read back safely, whatever it holds', () => {
  assert.deepEqual(parseRecent('["a b","c d","A B",3,null,"x"]'), ['a b', 'c d']);
  assert.deepEqual(parseRecent('not json'), []);
  assert.deepEqual(parseRecent('{"a":1}'), []);
  assert.deepEqual(parseRecent(null), []);
  assert.deepEqual(parseRecent(['ok  ok']), ['ok ok']);
  assert.equal(parseRecent(Array.from({ length: 30 }, (_, i) => `søk ${i}`)).length, RECENT_MAX);
});
