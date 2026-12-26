import assert from 'node:assert/strict';
import { test } from 'node:test';
import { behindFilter, cleanLink, cleanLinks, linkWarning } from './links.ts';
import { deLeet } from './brands.ts';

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
  assert.deepEqual([r.removed, r.links], [2, 2]);
  const many = cleanLinks('<a href="https://x.no/?utm_source=a&utm_medium=b&utm_campaign=c&fbclid=d">x</a>');
  assert.deepEqual([many.removed, many.links], [4, 1]); // one link, whatever was hung on it
  assert.equal(r.html, '<p><a class="b" href="https://shop.no/p?id=3">Kjøp</a> <a href=\'https://x.no/\'>Les</a> <a href="mailto:a@b.no?utm_source=1">m</a><img src="https://t.no/p.gif?utm_source=1"></p>');
  assert.deepEqual(cleanLinks('<p>nothing</p>'), { html: '<p>nothing</p>', removed: 0, links: 0 });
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

const safe = (to: string) => `https://eur02.safelinks.protection.outlook.com/?url=${encodeURIComponent(to)}&data=05%7C02%7Cmeg%40firma.no%7C0&sdata=abc%3D&reserved=0`;

test('a link that goes through a company\'s filter is judged by the place behind it', () => {
  assert.equal(behindFilter(safe('https://www.dnb.no/konto?a=1&b=2')), 'https://www.dnb.no/konto?a=1&b=2');
  assert.equal(behindFilter('https://urldefense.com/v3/__https://www.dnb.no/x?a=1__;!!abc!def$'), 'https://www.dnb.no/x?a=1');
  assert.equal(behindFilter('https://urldefense.com/v3/__https:/www.dnb.no/x__;!!abc!def$'), 'https://www.dnb.no/x'); // one of the slashes is often lost on the way
  assert.equal(behindFilter('https://urldefense.proofpoint.com/v2/url?u=https-3A__www.dnb.no_konto&d=DwMFaQ&c=x'), 'https://www.dnb.no/konto');
  assert.equal(behindFilter('https://linkprotect.cudasvc.com/url?a=https%3a%2f%2fwww.dnb.no%2f&c=E,1,x'), 'https://www.dnb.no/');
  assert.equal(behindFilter('https://www.google.com/url?q=https://www.dnb.no/&sa=D'), 'https://www.dnb.no/');
  for (const h of ['https://www.dnb.no/', 'https://safelinks.protection.outlook.com.evil.ru/?url=https%3A%2F%2Fdnb.no', 'https://eur02.safelinks.protection.outlook.com/?url=javascript%3Aalert(1)', 'https://eur02.safelinks.protection.outlook.com/?url=%E0%A4%A', 'https://www.google.com/search?q=https://x.no', 'mailto:a@b.no', '']) assert.equal(behindFilter(h), null, h);
});

test('the bank\'s own link behind a filter is not held up, and a false one behind it is', () => {
  assert.equal(linkWarning(safe('https://www.dnb.no/'), 'www.dnb.no'), null);
  assert.equal(linkWarning(safe('https://evil.ru/dnb'), 'www.dnb.no')?.kind, 'mismatch');
  assert.match(linkWarning(safe('https://evil.ru/dnb'), 'www.dnb.no')!.message, /goes to evil\.ru/);
  assert.equal(linkWarning(safe('https://paypa1.com/login'), 'Logg inn')?.kind, 'lookalike');
  assert.equal(linkWarning(safe('https://urldefense.com/v3/__https://paypa1.com/x__;!!a!b$'), 'x')?.host, 'paypa1.com'); // one filter in front of another
  assert.equal(linkWarning(safe('http://10.0.0.7/x'), 'x')?.kind, 'ip');
});

test('a company\'s own mail may send its links through a mailing service; nobody else\'s may', () => {
  const through = 'https://u123.ct.sendgrid.net/ls/click?upn=abc';
  assert.equal(linkWarning(through, 'www.dnb.no', { from: 'nyhetsbrev@dnb.no' }), null);
  assert.equal(linkWarning(through, 'www.dnb.no', { from: 'dnb@evil.ru' })?.kind, 'mismatch');
  assert.equal(linkWarning('https://epl.paypal-communication.com/T/v4', 'paypal.com'), null);
  assert.equal(linkWarning('https://www.dnbeiendom.no/bolig', 'dnb.no'), null);
  assert.equal(linkWarning('https://dnb-sikkerhet.no/', 'dnb.no')?.kind, 'mismatch');
});

test('Norwegian letters in an address are no reason to stop', () => {
  assert.equal(linkWarning('https://www.xn--blbr-roah.no/', 'Les mer'), null);
  assert.match(linkWarning('https://xn--pypal-4ve.com/', 'x')!.message, /another alphabet/);
});

test('hostile addresses behind filters are read in no time', () => {
  const t0 = Date.now();
  linkWarning(`https://urldefense.com/v3/__${'_'.repeat(100_000)}`, 'dnb.no'); linkWarning(`${'https://eur02.safelinks.protection.outlook.com/?url='.repeat(3000)}`, 'x'); linkWarning(safe('https://a.no/'.repeat(9000)), 'x');
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
});
