import assert from 'node:assert/strict';
import { domainToASCII } from 'node:url';
import { test } from 'node:test';
import { foreignLetters, plainLetters, readable } from './idn.ts';

test('an address is read back to the letters it was written with', () => {
  for (const host of ['blåbær.no', 'brønnøysund.no', 'www.smørbrød-på-hjul.no', 'müller.de', 'crème.fr', 'пример.com', 'пример.испытание', '例え.jp', 'ærfuglåsenøst.no', 'x.no']) assert.equal(readable(domainToASCII(host)), host, host);
});

test('an address that is not written that way, or is broken, is left alone', () => {
  for (const host of ['www.dnb.no', '', 'xn--', 'xn--a!.no', 'xn--99999999999999999999.no', `xn--${'a9'.repeat(200)}.no`]) assert.equal(typeof readable(host), 'string', host);
  assert.equal(readable('www.dnb.no'), 'www.dnb.no');
  assert.equal(readable('xn--a!.no'), 'xn--a!.no');
});

test('letters of another alphabet are told from ordinary European ones', () => {
  for (const host of ['blåbær.no', 'xn--blbr-roah.no', 'www.dnb.no', 'müller-söhne.de', 'office365.com', 'a_b.example']) assert.equal(foreignLetters(host), false, host);
  for (const host of ['xn--pypal-4ve.com', 'pаypal.com', 'gοοgle.com']) assert.equal(foreignLetters(host), true, host);
});

test('the nearest plain spelling', () => {
  assert.equal(plainLetters('Blåbær'), 'blabaer');
  assert.equal(plainLetters('páypal'), 'paypal');
  assert.equal(plainLetters('SMØRBRØD'), 'smorbrod');
});
