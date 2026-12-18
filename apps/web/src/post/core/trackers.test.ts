import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackerWords, trackersIn } from './trackers.ts';

test('a one-pixel picture is a tracker, and a mailing service is named when it is known', () => {
  const r = trackersIn('<p>Hei</p><img src="https://us1.list-manage.com/track/open.php?u=1&id=2" width="1" height="1">');
  assert.deepEqual(r, { count: 1, who: ['Mailchimp'] });
  assert.deepEqual(trackersIn('<img src="https://t.example.com/p.gif" style="width:1px;height:1px">'), { count: 1, who: ['example.com'] });
});

test('pictures called "open" or "pixel", and a service\'s picture with no file type, are trackers; a real picture is not', () => {
  assert.equal(trackersIn('<img src="https://x.no/email/open/abc123">').count, 1);
  assert.equal(trackersIn('<img src="https://x.no/pixel.gif?id=1">').count, 1);
  assert.equal(trackersIn('<img src="https://u1234.ct.sendgrid.net/wf/open?upn=abc">').count, 1);
  assert.equal(trackersIn('<img src="https://shop.no/images/banner.jpg" width="600">').count, 0);
  assert.equal(trackersIn('<img src="https://mcusercontent.com/abc/images/logo.png" width="200">').count, 0); // a logo from the same service is just a logo
  assert.equal(trackersIn('<img src="cid:logo"><img src="data:image/png;base64,AAAA" width="1" height="1">').count, 0); // the message's own pictures tell nobody anything
});

test('the same tracker twice is one, and several services are all named', () => {
  const html = '<img src="https://a.list-manage.com/track/open.php?u=1" width=1><img src="https://a.list-manage.com/track/open.php?u=2" width=1><img src="https://track.hubspotemail.net/e2t/o/x" width=1><img src="https://x.no/open.gif" width=1><img src="https://sendgrid.net/wf/open" width=1>';
  const r = trackersIn(html);
  assert.equal(r.count, 4);
  assert.deepEqual(r.who, ['Mailchimp', 'HubSpot', 'x.no', 'SendGrid']);
});

test('the words for it', () => {
  assert.equal(trackerWords({ count: 0, who: [] }), '');
  assert.equal(trackerWords({ count: 1, who: ['Mailchimp'] }), '1 tracker (Mailchimp)');
  assert.equal(trackerWords({ count: 2, who: ['Mailchimp', 'HubSpot'] }), '2 trackers (Mailchimp and HubSpot)');
  assert.equal(trackerWords({ count: 4, who: ['A', 'B', 'C', 'D'] }), '4 trackers (A, B and 2 more)');
});

test('hostile text is read in no time', () => {
  const t0 = Date.now();
  trackersIn('<img src="'.repeat(40_000)); trackersIn('<img '.repeat(60_000)); trackersIn(`<img src="https://${'a'.repeat(100_000)}`);
  assert.ok(Date.now() - t0 < 2500, `took ${Date.now() - t0} ms`);
});
