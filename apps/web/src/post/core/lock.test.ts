import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shouldLock } from './lock.ts';

test('Post locks when it was left for as long as was chosen, and not before', () => {
  const t = 1_000_000;
  assert.equal(shouldLock({ enabled: true, hiddenAt: t, now: t + 5, afterMin: 0 }), true);
  assert.equal(shouldLock({ enabled: true, hiddenAt: t, now: t + 59_999, afterMin: 1 }), false);
  assert.equal(shouldLock({ enabled: true, hiddenAt: t, now: t + 60_000, afterMin: 1 }), true);
  assert.equal(shouldLock({ enabled: true, hiddenAt: t, now: t + 14 * 60_000, afterMin: 15 }), false);
  assert.equal(shouldLock({ enabled: true, hiddenAt: t, now: t + 15 * 60_000, afterMin: 15 }), true);
});

test('no lock, or never left, is never a reason to lock', () => {
  assert.equal(shouldLock({ enabled: false, hiddenAt: 0, now: 10 ** 12, afterMin: 0 }), false);
  assert.equal(shouldLock({ enabled: true, hiddenAt: null, now: 10 ** 12, afterMin: 0 }), false);
});
