import assert from 'node:assert/strict';
import { test } from 'node:test';
import { senderNotes } from './sender.ts';

const ids = (name: string, address: string, o = {}) => senderNotes({ fromName: name, fromAddress: address }, o).map((n) => n.id);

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
});

test('a name that is also a word, a person or part of another name is not a claim to be the company', () => {
  for (const [name, address] of [
    ['Visa Application Centre', 'info@vfsglobal.com'], ['Nav Hansen', 'nav@privat.example'], ['Brooklyn Nets', 'news@nba.com'], ['Bring a Trailer', 'daily@bringatrailer.com'],
    ['Apple Valley School', 'post@avs.example'], ['Kari (Telenor)', 'kari@konsulent.no'], ['Ola via Google Docs', 'ola@firma.no'],
  ]) assert.deepEqual(ids(name, address), [], `${name} <${address}>`);
  for (const name of ['Visa', 'Visa Norge', 'NAV', 'Nets Norge AS', 'Apple ID', 'Bank ID', 'Pay Pal', 'Posten sporing']) assert.deepEqual(ids(name, 'x7q@evil.ru'), ['brand'], name);
});

test('the other addresses a company really uses are not called out; its name with bait behind it is', () => {
  for (const [name, address] of [
    ['Vipps MobilePay', 'noreply@vippsmobilepay.com'], ['DNB Eiendom', 'post@dnbeiendom.no'], ['Nordea Liv', 'post@nordealiv.no'], ['Microsoft Rewards', 'a@email.microsoftrewards.com'],
    ['PayPal', 'paypal@mail.paypal-communication.com'], ['Apple Music', 'x@new.itunes.com'], ['Amazon Prime Video', 'x@primevideo.com'], ['Dropbox', 'no-reply@dropboxmail.com'],
  ]) assert.deepEqual(ids(name, address), [], `${name} <${address}>`);
  for (const [name, address] of [['DNB', 'x@dnb-sikkerhet.no'], ['DNB', 'x@dnbkonto.no'], ['PayPal', 'x@paypalsecurity.com'], ['Vipps', 'x@vipps-betaling.com'], ['Vipps', 'x@minvipps.com']]) assert.deepEqual(ids(name, address), ['brand'], address);
});

test('names with dots in them, and the same shop with another ending, are not addresses of another place', () => {
  for (const [name, address] of [['A.B.Hansen', 'post@abhansen.no'], ['Dr.med Hansen', 'x@legen.no'], ['J.K.Rowling', 'jk@author.example'], ['Lyko.com', 'hei@lyko.no'], ['Amazon.com', 'x@amazon.de'], ['Insta @olahansen', 'ola@firma.no']]) assert.deepEqual(ids(name, address), [], name);
  assert.deepEqual(ids('kundeservice@dnb.no', 'x@evil.ru'), ['spoof']);
});

test('mail from your own company is not compared with famous names: a "could not be delivered" message comes from your own address', () => {
  const ndr = 'MicrosoftExchange329e71ec88ae4615bbc36ab6ce41109e@firma.no';
  assert.deepEqual(ids('Microsoft Outlook', ndr, { me: 'meg@firma.no' }), []);
  assert.deepEqual(ids('Microsoft Outlook', ndr), ['brand']);
  assert.deepEqual(ids('Microsoft', 'someone@gmail.com', { me: 'meg@gmail.com' }), ['brand']); // everybody shares gmail.com: that is not a company of yours
});

test('Norwegian letters in an address are ordinary; letters of another alphabet are not', () => {
  assert.deepEqual(ids('Blåbær', 'post@xn--blbr-roah.no'), []);
  assert.deepEqual(ids('Blåbær', 'post@blåbær.no'), []);
  assert.match(senderNotes({ fromName: 'Kari', fromAddress: 'kari@xn--pypal-4ve.com' })[0].text, /another alphabet/);
  assert.match(senderNotes({ fromName: 'PayPal', fromAddress: 'a@páypal.com' })[0].text, /páypal\.com imitates PayPal/);
});

test('a sender you write with is not held to its name, and one you said is fine is never mentioned again', () => {
  assert.deepEqual(ids('DNB-gutta', 'ola@fotball.no', { known: new Set(['ola@fotball.no']) }), []);
  assert.deepEqual(ids('PayPal', 'service@paypa1.com', { known: new Set(['service@paypa1.com']) }), ['lookalike']); // an address that imitates one is still worth a look
  assert.deepEqual(ids('PayPal', 'x@partner.example', { fine: ['x@partner.example'] }), []);
});

test('look-alike addresses and look-alike letters are called out', () => {
  assert.deepEqual(ids('PayPal', 'service@paypa1.com'), ['lookalike']);
  assert.deepEqual(ids('Microsoft', 'a@rnicrosoft.com'), ['lookalike']);
  assert.deepEqual(ids('Kari', 'kari@xn--pypal-4ve.com'), ['lookalike']);
  assert.deepEqual(ids('Kari', 'kari@paypal.com'), []);
});

test('the first mail from an address is only a note, only when Outlook has said so, and only when nothing worse is wrong', () => {
  const m = { fromName: 'Ny Person', fromAddress: 'ny@firma.no' };
  assert.deepEqual(senderNotes(m, { first: true }).map((x) => [x.id, x.level]), [['first', 'info']]);
  assert.deepEqual(senderNotes(m), []);
  assert.deepEqual(senderNotes(m, { first: false }), []);
  assert.deepEqual(senderNotes(m, { first: true, known: new Set(['ny@firma.no']) }), []);
  assert.deepEqual(senderNotes({ fromName: 'PayPal', fromAddress: 'x@evil.ru' }, { first: true }).map((x) => x.id), ['brand']);
});

test('mail you wrote, and an address with no place after the @, are not looked at', () => {
  assert.deepEqual(senderNotes({ fromName: 'PayPal', fromAddress: 'x@evil.ru' }, { mine: true }), []);
  assert.deepEqual(senderNotes({ fromName: 'x', fromAddress: 'broken' }), []);
  assert.deepEqual(senderNotes({ fromName: '', fromAddress: '' }), []);
});
