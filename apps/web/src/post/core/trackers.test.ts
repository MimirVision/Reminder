import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackerWords, trackersIn, withoutTrackers } from './trackers.ts';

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

test('a real picture is never mistaken for a tracker because of its name, its shape or where it comes from', () => {
  for (const tag of [
    '<img src="https://shop.no/images/open-house.jpg">', '<img src="https://shop.no/read-more.png">', '<img src="https://shop.no/track-order.png" width="200">', '<img src="https://track.shop.no/banner.jpg">',
    '<img src="https://shop.no/spacer.gif" width="1" height="20">', '<img src="https://shop.no/spacer.gif" width="1" height="1">', '<img src="https://shop.no/line.png" width="600" height="1">',
    '<img src="https://mcusercontent.com/a/moving-picture.gif">', '<img class="mobile" src="https://shop.no/banner-mobile.jpg" style="display:none">', '<img class="m" src="https://shop.no/b.jpg" width="0" height="0">',
    '<img alt="track" src="https://shop.no/p/1" width="300">', '<img data-src="https://t.no/open?x=1" src="https://shop.no/a.png">',
  ]) assert.equal(trackersIn(tag).count, 0, tag);
  for (const tag of [
    '<img src="https://t.no/x.png?u=123" width="1" height="1">', '<img src="https://shop.no/blank.gif?id=77" width="1">', '<img src="//t.no/e?m=1" height="0" width="0">', '<img src="https://track.shop.no/e/abc">',
    '<img src="https://x.no/m?u=9" style="display:none">', '<img src="https://x.no/m" style="width: 1px !important; height: 1px">', "<img src='https://a.emltrk.com/a?d=x' width='1px' height='1px'>",
  ]) assert.equal(trackersIn(tag).count, 1, tag);
});

test('the trackers are taken out of the message and everything else is left exactly as it was', () => {
  const r = withoutTrackers('<p>Hei</p><img src="https://shop.no/a.jpg" width="300"><img src="https://a.list-manage.com/track/open.php?u=1" width=1 height=1><p>Ha det</p><IMG SRC="https://t.no/open.gif?x=1">');
  assert.equal(r.html, '<p>Hei</p><img src="https://shop.no/a.jpg" width="300"><p>Ha det</p>');
  assert.deepEqual([r.count, r.who], [2, ['Mailchimp', 't.no']]);
  const plain = '<p>Bare tekst</p><img src="cid:logo" width="1" height="1">';
  assert.equal(withoutTrackers(plain).html, plain);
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
