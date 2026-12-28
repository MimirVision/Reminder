import test from 'node:test';
import assert from 'node:assert/strict';
import { dayGroup, rowTime, shortTime, initials, displayName, fileSize, senderHue, AVATAR_HUES } from './format.ts';

const now = new Date(2026, 9, 5, 14, 0); // Mon 5 Oct 2026, local

test('today shows the time, this week the weekday, older the date', () => {
  assert.equal(shortTime(new Date(2026, 9, 5, 8, 42).toISOString(), now), '08:42');
  assert.equal(shortTime(new Date(2026, 9, 2, 8, 0).toISOString(), now), 'Fri');
  assert.match(shortTime(new Date(2026, 8, 20, 8, 0).toISOString(), now), /^20 Sep/);
  assert.match(shortTime(new Date(2025, 8, 20, 8, 0).toISOString(), now), /2025/);
});

test('a row under a day heading shows the time, one under a month the date', () => {
  assert.equal(rowTime(new Date(2026, 9, 5, 8, 42).toISOString(), now), '08:42');
  assert.equal(rowTime(new Date(2026, 9, 4, 23, 5).toISOString(), now), '23:05', 'under Yesterday');
  assert.equal(rowTime(new Date(2026, 8, 29, 7, 0).toISOString(), now), '07:00', 'under Tuesday, the last day with a name');
  assert.match(rowTime(new Date(2026, 8, 28, 7, 0).toISOString(), now), /^28 Sep/, 'under September');
  assert.match(rowTime(new Date(2025, 8, 20, 8, 0).toISOString(), now), /2025/);
  // the row and the heading agree on what counts as a day with a name, whatever the hour
  for (let h = 0; h < 24 * 9; h += 5) {
    const at = new Date(now.getTime() - h * 3_600_000).toISOString();
    const month = /^(January|February|March|April|May|June|July|August|September|October|November|December)/.test(dayGroup(at, now));
    assert.equal(/^\d\d:\d\d$/.test(rowTime(at, now)), !month, at);
  }
});

test('groups: Today, Yesterday, weekday, month', () => {
  assert.equal(dayGroup(new Date(2026, 9, 5, 1).toISOString(), now), 'Today');
  assert.equal(dayGroup(new Date(2026, 9, 4, 23).toISOString(), now), 'Yesterday');
  assert.equal(dayGroup(new Date(2026, 9, 2, 9).toISOString(), now), 'Friday');
  assert.equal(dayGroup(new Date(2026, 8, 12, 9).toISOString(), now), 'September');
});

test('initials handle one name, two names, dots and empty names', () => {
  assert.equal(initials('Maja Berg'), 'MB');
  assert.equal(initials('Maja'), 'MA');
  assert.equal(initials('', 'anna.larsen@x.no'), 'AL');
  assert.equal(initials('', ''), '?');
});

test('display name falls back to the address', () => {
  assert.equal(displayName(' ', 'a@b.no'), 'a@b.no');
  assert.equal(displayName('Anna', 'a@b.no'), 'Anna');
});

test('file sizes', () => {
  assert.equal(fileSize(900), '900 B');
  assert.equal(fileSize(2048), '2 KB');
  assert.equal(fileSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(fileSize(1.5 * 1024 ** 3), '1.5 GB');
  assert.equal(fileSize(10 * 1024 ** 3), '10 GB');
});

test('a sender keeps one colour: it follows the address, not the display name or the case', () => {
  assert.equal(senderHue('Maria.Lund@Outlook.com', 'Maria Lund'), senderHue('maria.lund@outlook.com', 'M. Lund'));
  assert.equal(senderHue('  a@b.no '), senderHue('a@b.no'));
  assert.equal(senderHue('', 'Maria Lund'), senderHue('', 'maria lund'), 'with no address the name is used');
  assert.ok((AVATAR_HUES as readonly number[]).includes(senderHue('x@y.no')));
});

test('colours are spread over all ten hues, none of them dominating', () => {
  const n = new Map<number, number>();
  for (let i = 0; i < 500; i++) { const h = senderHue(`person${i}@firma${i % 37}.no`); n.set(h, (n.get(h) ?? 0) + 1); }
  assert.equal(n.size, AVATAR_HUES.length);
  for (const [h, c] of n) assert.ok(c > 20 && c < 100, `hue ${h} got ${c} of 500`);
});

test('initials: whole letters only, never half an emoji or a bracket', () => {
  assert.equal(initials('(Ola) Hansen'), 'OH');
  assert.equal(initials('Larsen, Anna'), 'LA');
  assert.equal(initials('😀 Kari Nordmann'), 'KN');
  assert.equal(initials('😀'), '?');
  assert.equal(initials('Åse'), 'ÅS');
  assert.equal(initials('Ola', ''), 'OL');
  assert.equal(initials('', 'post@firma.no'), 'PO');
  assert.equal(initials('"', ''), '?');
});

test('a name made only of emoji takes its initials from the address instead', () => {
  assert.equal(initials('😀🎉🔥', 'emoji@example.no'), 'EM');
  assert.equal(initials('!!!', 'kari.nordmann@x.no'), 'KN');
  assert.equal(initials('😀', ''), '?');
  assert.equal(initials('😀 Kari', 'k@x.no'), 'K'.concat('A'));
});
