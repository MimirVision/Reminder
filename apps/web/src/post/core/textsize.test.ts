import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fontTagRules, grown, scaleText } from './textsize.ts';

test('every fixed size in a style grows, whatever way it was written', () => {
  assert.equal(scaleText('<p style="font-size:10px">x</p>', 1.5), '<p style="font-size:15px">x</p>');
  assert.equal(scaleText('<p style="color:red; font-size: 12pt; margin:4px">x</p>', 1.5), '<p style="color:red; font-size: 24px; margin:4px">x</p>'); // 12pt is 16px
  assert.equal(scaleText("<p style='font-size:small'>x</p>", 1.5), "<p style='font-size:19.5px'>x</p>");
  assert.equal(scaleText('<p style="font:bold 14px/20px Arial, sans-serif">x</p>', 1.5), '<p style="font:bold 21px/30px Arial, sans-serif">x</p>');
  assert.equal(scaleText('<p style="font-size:16px;line-height:20px">x</p>', 1.5), '<p style="font-size:24px;line-height:30px">x</p>');
  assert.equal(scaleText('<p style="font-size:1rem">x</p>', 1.5), '<p style="font-size:24px">x</p>');
  assert.equal(scaleText('<style>.a{font-size:14px;line-height:1.4}\n.b { font-size : 10px !important }</style>', 1.5), '<style>.a{font-size:21px;line-height:1.4}\n.b { font-size : 15px !important }</style>');
});

test('sizes that follow the text around them, other lengths and the words of the message are left alone', () => {
  for (const html of ['<p style="font-size:1.2em">x</p>', '<p style="font-size:120%">x</p>', '<p style="font-size:larger">x</p>', '<p style="line-height:1.5">x</p>', '<p style="line-height:normal;width:300px;padding:10px 12px">x</p>', '<p>font-size:14px and style="font-size:14px"</p>', '<p style="mso-line-height-alt:18px;font-family:Arial">x</p>', '<img width="200" height="10px">'])
    assert.equal(scaleText(html, 1.5), html);
});

test('a headline grows only as much as ordinary text, and nothing changes at the normal size', () => {
  assert.equal(grown(14, 1.5), 21);
  assert.equal(grown(40, 1.5), 50);
  assert.equal(grown(40, 0.9), 38);
  assert.equal(grown(0, 1.5), 0);
  const html = '<p style="font-size:14px">x</p>';
  assert.equal(scaleText(html, 1), html);
  assert.equal(fontTagRules(1), '');
  assert.match(fontTagRules(1.5), /font\[size="2"\]\{font-size:19\.5px\}/);
});

test('hostile text is read in no time', () => {
  const t0 = Date.now();
  for (const h of ['<a '.repeat(60_000), '<style>'.repeat(20_000), `<p style="${'font:'.repeat(40_000)}">`, `<p style="font-size:${'1'.repeat(100_000)}">`, `<style>${'font-size:'.repeat(30_000)}`, ` style="${'"'.repeat(60_000)}`]) scaleText(h, 1.3);
  assert.ok(Date.now() - t0 < 2500, `took ${Date.now() - t0} ms`);
});
