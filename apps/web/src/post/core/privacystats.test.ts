import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addStats, NO_STATS, parseStats } from './privacystats.ts';

test('a message is counted once, however often it is opened, and one with nothing to count is not counted', () => {
  let s = addStats(NO_STATS, 'a|1', { trackers: 2, links: 3 });
  assert.deepEqual(s, { trackers: 2, links: 3, messages: 1, seen: ['a|1'], v: 2 });
  assert.equal(addStats(s, 'a|1', { trackers: 5, links: 5 }), s);
  s = addStats(s, 'a|2', { trackers: 0, links: 1 });
  assert.deepEqual([s.trackers, s.links, s.messages], [2, 4, 2]);
  assert.equal(addStats(s, 'a|3', { trackers: 0, links: 0 }), s);
});

test('only the last four hundred messages are remembered', () => {
  let s = NO_STATS;
  for (let i = 0; i < 500; i++) s = addStats(s, `k${i}`, { trackers: 1, links: 0 });
  assert.equal(s.seen.length, 400);
  assert.equal(s.trackers, 500);
  assert.equal(s.seen[0], 'k100');
});

test('saved numbers are read back safely', () => {
  assert.deepEqual(parseStats('{"trackers":7,"links":2,"messages":3,"seen":["x",4],"v":2}'), { trackers: 7, links: 2, messages: 3, seen: ['x'], v: 2 });
  for (const bad of ['', 'nope', '[]', 'null', '{"trackers":-4,"links":"x"}', undefined]) assert.deepEqual(parseStats(bad as string), bad === '{"trackers":-4,"links":"x"}' ? NO_STATS : NO_STATS, String(bad));
});

test('the number of links the first version kept (it counted codes) starts over; the rest goes on', () => {
  assert.deepEqual(parseStats('{"trackers":7,"links":41,"messages":3,"seen":["x"]}'), { trackers: 7, links: 0, messages: 3, seen: ['x'], v: 2 });
});
