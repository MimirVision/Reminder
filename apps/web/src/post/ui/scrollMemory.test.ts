import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forgetSpot, keepSpot, spotOf } from './scrollMemory.ts';

test('a spot is remembered with how much of the list was shown, and forgotten at the top', () => {
  keepSpot('a', 1200, 120, 1000);
  assert.deepEqual(spotOf('a', 2000), { top: 1200, limit: 120 });
  keepSpot('a', 3, 60, 1500);
  assert.equal(spotOf('a', 2000), undefined);
});

test('a spot older than half an hour is gone, and only the newest thirty are kept', () => {
  keepSpot('old', 500, 60, 0);
  assert.equal(spotOf('old', 31 * 60_000), undefined);
  for (let i = 0; i < 40; i++) keepSpot(`k${i}`, 100 + i, 60, 10_000 + i);
  assert.equal(spotOf('k0', 10_100), undefined);
  assert.deepEqual(spotOf('k39', 10_100), { top: 139, limit: 60 });
  forgetSpot('k39');
  assert.equal(spotOf('k39', 10_100), undefined);
});
