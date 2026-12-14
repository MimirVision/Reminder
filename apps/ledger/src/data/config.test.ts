import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout } from './config';
import { friendlyError } from './repo';

describe('requests that never answer', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives a request without its own signal a time limit', async () => {
    const fetch = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetch);
    await fetchWithTimeout('https://example.test/auth', { method: 'POST' });
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('leaves a request that brings its own signal alone', async () => {
    const fetch = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetch);
    const own = new AbortController().signal;
    await fetchWithTimeout('https://example.test/rest', { signal: own });
    expect((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].signal).toBe(own);
  });

  it('says plainly when the server took too long', () => {
    const msg = 'The server took too long to answer. Check your connection and try again.';
    expect(friendlyError({ message: 'AbortError: signal is aborted without reason' })).toBe(msg);
    expect(friendlyError({ message: 'TimeoutError: signal timed out' })).toBe(msg);
    expect(friendlyError({ message: 'TypeError: Failed to fetch' })).toMatch(/Couldn’t reach the server/);
  });
});
