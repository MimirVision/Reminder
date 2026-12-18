import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanLink, cleanLinks, deLeet, linkWarning } from './links.ts';

test('tracking is taken out of an address, and what the link needs stays', () => {
  assert.deepEqual(cleanLink('https://shop.no/p/1?utm_source=mail&utm_medium=email&color=red&fbclid=abc#top'), { href: 'https://shop.no/p/1?color=red#top', removed: 3 });
  assert.deepEqual(cleanLink('https://x.no/a?utm_source=a'), { href: 'https://x.no/a', removed: 1 });
  assert.deepEqual(cleanLink('https://x.no/a?id=7&mc_eid=1&mc_cid=2&_hsenc=x&mkt_tok=y'), { href: 'https://x.no/a?id=7', removed: 4 });
  assert.deepEqual(cleanLink('https://x.no/a?q=hello%20world&gclid=1'), { href: 'https://x.no/a?q=hello%20world', removed: 1 });
});

test('an address with nothing to take out, or that is not a web address, is left exactly as it was', () => {
  for (const h of ['https://x.no/a?id=7&ref=github&cid=3', 'https://x.no/', 'mailto:a@b.no?utm_source=x', 'tel:+4790000000', 'not a link', '', 'https://x.no/a?utm=1']) assert.deepEqual(cleanLink(h), { href: h, removed: 0 }, h);
  assert.deepEqual(cleanLink('https://x.no/a?%75tm_source=1'), { href: 'https://x.no/a', removed: 1 }); // the name written with a %-code is the same name
});

test('links in a message are cleaned in place, in the way they were written', () => {
  const r = cleanLinks('<p><a class="b" href="https://shop.no/p?utm_source=a&amp;id=3">Kjøp</a> <a href=\'https://x.no/?fbclid=z\'>Les</a> <a href="mailto:a@b.no?utm_source=1">m</a><img src="https://t.no/p.gif?utm_source=1"></p>');
  assert.equal(r.removed, 2);
  assert.equal(r.html, '<p><a class="b" href="https://shop.no/p?id=3">Kjøp</a> <a href=\'https://x.no/\'>Les</a> <a href="mailto:a@b.no?utm_source=1">m</a><img src="https://t.no/p.gif?utm_source=1"></p>');
  assert.deepEqual(cleanLinks('<p>nothing</p>'), { html: '<p>nothing</p>', removed: 0 });
});

test('a link is not read further than a sensible length, and hostile text is handled in no time', () => {
  const t0 = Date.now();
  cleanLinks('<a href="https://x.no/?'.repeat(40_000)); cleanLinks('<a '.repeat(60_000)); cleanLinks(`<a href="https://${'x'.repeat(100_000)}`);
  assert.ok(Date.now() - t0 < 2500, `took ${Date.now() - t0} ms`);
});

test('swapped letters are read back to the name they imitate', () => {
  assert.equal(deLeet('paypa1'), 'paypal');
  assert.equal(deLeet('rnicrosoft'), 'microsoft');
  assert.equal(deLeet('g00gle'), 'google');
});

test('a link that names a bank or a big brand and goes somewhere else is worth a pause', () => {
  assert.equal(linkWarning('https://secure-login.evil.ru/paypal', 'https://www.paypal.com/signin')?.kind, 'mismatch');
  assert.equal(linkWarning('https://evil.ru/x', 'dnb.no')?.kind, 'mismatch');
  assert.match(linkWarning('https://evil.ru/x', 'vipps.no/logg-inn')!.message, /vipps\.no.*evil\.ru/);
  assert.equal(linkWarning('https://www.paypal.com/signin', 'https://paypal.com/signin'), null);
  assert.equal(linkWarning('https://accounts.google.com/x', 'google.com'), null);
});

test('ordinary links are never held up: other names in the text, tracking redirects, buttons', () => {
  assert.equal(linkWarning('https://click.mailer.com/abc', 'https://shop.no/tilbud'), null); // a tracking redirect to an ordinary shop
  assert.equal(linkWarning('https://x.no/a', 'Les mer'), null);
  assert.equal(linkWarning('https://x.no/a', ''), null);
  assert.equal(linkWarning('mailto:a@b.no', 'paypal.com'), null);
  assert.equal(linkWarning('https://example.com/', 'example.com'), null);
});

test('an @ in front of the real place, a bare number, and look-alike names are warned about whatever the text says', () => {
  assert.equal(linkWarning('https://paypal.com@evil.ru/login', 'Logg inn')?.kind, 'userinfo');
  assert.match(linkWarning('https://paypal.com@evil.ru/login', 'x')!.message, /evil\.ru/);
  assert.equal(linkWarning('http://192.168.4.7/login', 'Logg inn')?.kind, 'ip');
  assert.equal(linkWarning('https://paypa1.com/login', 'Logg inn')?.kind, 'lookalike');
  assert.equal(linkWarning('https://secure.rnicrosoft.com/', 'x')?.kind, 'lookalike');
  assert.equal(linkWarning('https://xn--pypal-4ve.com/', 'x')?.kind, 'lookalike');
  assert.equal(linkWarning('https://paypal.com/', 'x'), null);
});
