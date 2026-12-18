import assert from 'node:assert/strict';
import { test } from 'node:test';
import { senderNotes } from './sender.ts';

const ids = (name: string, address: string, o = {}) => senderNotes({ fromName: name, fromAddress: address }, { earlier: true, ...o }).map((n) => n.id);

test('a name that is an address of another place is called out', () => {
  assert.deepEqual(ids('support@paypal.com', 'x7q@mail-service.ru'), ['spoof']);
  assert.deepEqual(ids('PayPal <service@paypal.com>', 'x7q@mail-service.ru'), ['spoof']);
  assert.deepEqual(ids('www.dnb.no', 'a@kampanje.example'), ['spoof']);
  assert.match(senderNotes({ fromName: 'support@paypal.com', fromAddress: 'x@evil.ru' })[0].text, /paypal\.com.*evil\.ru/);
});

test('a name that says the same place the mail comes from is fine', () => {
  assert.deepEqual(ids('support@paypal.com', 'service@intl.paypal.com'), []);
  assert.deepEqual(ids('shop.no', 'post@shop.no'), []);
  assert.deepEqual(ids('Ola Hansen', 'ola@firma.no'), []);
});

test('a company name on mail from an address that is not theirs is called out; theirs, and their other names, are not', () => {
  assert.deepEqual(ids('PayPal', 'noreply@secure-mail.example'), ['brand']);
  assert.match(senderNotes({ fromName: 'PayPal', fromAddress: 'x@evil.ru' })[0].text, /name says PayPal, but/);
  assert.match(senderNotes({ fromName: 'dnb kundeservice', fromAddress: 'x@evil.ru' })[0].text, /says DNB/);
  assert.deepEqual(ids('Vipps kundeservice', 'x@mail.ru'), ['brand']);
  assert.deepEqual(ids('Apple Support', 'noreply@email.apple.com'), []);
  assert.deepEqual(ids('Apple', 'x@icloud.com'), []);
  assert.deepEqual(ids('Microsoft account team', 'security@accountprotection.microsoft.com'), []);
  assert.deepEqual(ids('Amazon Marketplace', 'seller@marketplace.amazon.com'), []);
  assert.deepEqual(ids('Posten Bring', 'noreply@bring.no'), []);
  assert.deepEqual(ids('Ola via Google Docs', 'drive-shares@docs.google.com'), []);
  assert.deepEqual(ids('Nav Hansen', 'nav@privat.example'), ['brand']); // a person called Nav is rare enough, and a hint is only a hint
});

test('look-alike addresses and look-alike letters are called out', () => {
  assert.deepEqual(ids('PayPal', 'service@paypa1.com'), ['lookalike']);
  assert.deepEqual(ids('Microsoft', 'a@rnicrosoft.com'), ['lookalike']);
  assert.deepEqual(ids('Kari', 'kari@xn--pypal-4ve.com'), ['lookalike']);
  assert.deepEqual(ids('Kari', 'kari@paypal.com'), []);
});

test('someone Post has not seen before is only a note, and only when nothing worse is wrong', () => {
  const n = senderNotes({ fromName: 'Ny Person', fromAddress: 'ny@firma.no' });
  assert.deepEqual(n.map((x) => [x.id, x.level]), [['first', 'info']]);
  assert.deepEqual(senderNotes({ fromName: 'Ny Person', fromAddress: 'ny@firma.no' }, { known: new Set(['ny@firma.no']) }), []);
  assert.deepEqual(senderNotes({ fromName: 'Ny Person', fromAddress: 'ny@firma.no' }, { earlier: true }), []);
  assert.deepEqual(senderNotes({ fromName: 'PayPal', fromAddress: 'x@evil.ru' }).map((x) => x.id), ['brand']);
});

test('mail you wrote, and an address with no place after the @, are not looked at', () => {
  assert.deepEqual(senderNotes({ fromName: 'PayPal', fromAddress: 'x@evil.ru' }, { mine: true }), []);
  assert.deepEqual(senderNotes({ fromName: 'x', fromAddress: 'broken' }), []);
  assert.deepEqual(senderNotes({ fromName: '', fromAddress: '' }), []);
});
