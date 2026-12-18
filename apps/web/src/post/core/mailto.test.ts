import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMailto } from './mailto.ts';

test('an address, with or without what the link asks for', () => {
  assert.deepEqual(parseMailto('mailto:ola@firma.no'), { to: ['ola@firma.no'], cc: [], subject: '', body: '' });
  assert.deepEqual(parseMailto('MAILTO:Ola@Firma.no?subject=Hei%20p%C3%A5%20deg&body=Line%201%0ALine%202&cc=kari@x.no,anna@y.no'), { to: ['ola@firma.no'], cc: ['kari@x.no', 'anna@y.no'], subject: 'Hei på deg', body: 'Line 1\nLine 2' });
});

test('several addresses, in the path or in to=, and a plus sign is a space in the subject', () => {
  assert.deepEqual(parseMailto('mailto:a@x.no,b@y.no?to=c@z.no&subject=a+b')?.to, ['a@x.no', 'b@y.no', 'c@z.no']);
  assert.equal(parseMailto('mailto:a@x.no?subject=a+b')?.subject, 'a b');
  assert.deepEqual(parseMailto('mailto:%6Fla@firma.no')?.to, ['ola@firma.no']);
});

test('anything that is not a link to somebody gives nothing', () => {
  for (const h of ['https://x.no', 'mailto:', 'mailto:nobody', 'mailto:?subject=x', 'mailto:not an address@x.no', 'javascript:alert(1)', '', 'mailto:a@b']) assert.equal(parseMailto(h), null, h);
});

test('a link may only ask for a message: bcc and headers are not read, and what is asked for is capped', () => {
  const r = parseMailto('mailto:a@x.no?bcc=evil@z.no&x-header=1&subject=' + 'x'.repeat(1000));
  assert.deepEqual(r?.cc, []);
  assert.equal(r?.subject.length, 300);
  assert.deepEqual(r?.to, ['a@x.no']);
});
