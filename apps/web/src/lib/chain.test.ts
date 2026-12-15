import test from 'node:test';
import assert from 'node:assert/strict';
import { chainCategory, chainName, chainPattern, chainQuery, isChain } from './chain.ts';

test('a typed chain becomes a tidy category', () => {
  assert.equal(chainCategory('  Coop   Obs Bygg '), 'chain:Coop Obs Bygg');
  assert.equal(chainCategory('coop obs bygg'), 'chain:Coop Obs Bygg');
  assert.equal(chainCategory('x'), null);
  assert.equal(chainCategory('Obs "Bygg"; drop'), 'chain:Obs Bygg Drop');
  assert.ok(isChain('chain:Rema 1000'));
  assert.ok(!isChain('pharmacy') && !isChain('chain:'));
  assert.equal(chainName('chain:Rema 1000'), 'Rema 1000');
  assert.equal(chainName('pharmacy'), 'pharmacy');
});

test('the Overpass query matches name or brand, words in order', () => {
  assert.equal(chainPattern('chain:Coop Obs Bygg'), 'Coop[ -]Obs[ -]Bygg');
  const q = chainQuery('chain:Coop Obs Bygg', 59.9, 10.7, 8000);
  assert.match(q, /nwr\["name"~"Coop\[ -\]Obs\[ -\]Bygg",i\]\(around:8000,59.9,10.7\)/);
  assert.match(q, /nwr\["brand"~"Coop/);
  assert.ok(!chainQuery('chain:a.b+c', 0, 0, 1).includes('"a.b'), 'regex characters are escaped');
});
