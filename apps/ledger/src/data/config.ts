import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Built as a single self-contained page for claude.ai (npm run build:artifact): memory routing, copy instead of download. */
export const IS_ARTIFACT = import.meta.env.VITE_TARGET === 'artifact';
/** The theme when none is chosen: the hosted page follows the viewer's own theme. */
export const DEFAULT_THEME = IS_ARTIFACT ? 'system' : 'light';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && key);

const DEMO_KEY = 'ledger-mode';

/** Demo mode when no Supabase project is configured, or when the person chose to explore the demo. */
export function wantsDemo(): boolean {
  if (!supabaseConfigured) return true;
  if (new URLSearchParams(location.search).has('demo')) return true;
  try { return localStorage.getItem(DEMO_KEY) === 'demo'; } catch { return false; }
}

export function setDemoChoice(demo: boolean) {
  try { if (demo) localStorage.setItem(DEMO_KEY, 'demo'); else localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
}

/** How long a request to Supabase may take. A server that never answers then shows as an error with a way on, never as a page that loads forever. */
export const REQUEST_TIMEOUT_MS = 25_000;

/** fetch that gives up after REQUEST_TIMEOUT_MS. A request that brings its own abort signal (database reads and writes do) keeps it. */
export function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.signal || typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') return fetch(input, init);
  return fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

// A storage key of its own, so Ledger's sign-in never collides with Home Memory or Post on the same domain.
const AUTH_KEY = 'ledger-auth';

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!supabaseConfigured) throw new Error('Supabase is not configured');
  client ??= createClient(url!, key!, {
    auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true },
    db: { timeout: REQUEST_TIMEOUT_MS },
    global: { fetch: fetchWithTimeout },
  });
  return client;
}

/** Forgets the sign-in on this device without asking the server, for when the server doesn't answer. The data stays in the database. */
export function forgetSignIn() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(AUTH_KEY)) localStorage.removeItem(k);
  } catch { /* storage blocked: nothing saved to forget */ }
}

/** True when an error means Ledger's tables or functions are not installed in this project yet. */
export function isNotInstalled(e: unknown): boolean {
  const err = e as { code?: string; message?: string };
  return ['PGRST202', 'PGRST205', '42P01', '42883'].includes(err?.code ?? '') || /ledger_\w+.*(does not exist|schema cache)/.test(err?.message ?? '');
}
