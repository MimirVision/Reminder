// The phone's own way of proving it is you: Face ID, Touch ID or the passcode, asked for through the browser's passkey support (WebAuthn). A key is made on
// this phone once; unlocking asks the phone to prove it with that key, which it only does after Face ID, Touch ID or the passcode. Nothing is sent anywhere.

const CRED = 'post.lockcred';

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Whether this browser can ask the phone for Face ID, Touch ID or the passcode. */
export async function lockSupported(): Promise<boolean> {
  try {
    if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

// Opening Post means "I have looked", and that clears the number on the icon. While Post is locked nothing has been looked at yet, so it waits until it is opened.
let shut = false;
let held: (() => void) | null = null;
export function setShut(v: boolean): void { shut = v; if (!v && held) { const fn = held; held = null; fn(); } }
/** Does it now, or once Post has been unlocked. Only the last one is kept: they all say the same thing, that everything has been looked at. */
export function whenOpen(fn: () => void): void { if (shut) held = fn; else fn(); }

export const hasLockKey = (): boolean => { try { return !!localStorage.getItem(CRED); } catch { return false; } };
export function forgetLockKey(): void { try { localStorage.removeItem(CRED); } catch { /* nothing to forget */ } }

const reason = (e: unknown) => ((e as { name?: string })?.name === 'NotAllowedError' ? 'That was cancelled or not recognised.' : e instanceof Error && e.message ? e.message : 'The phone would not do that.');

/** Makes the key on this phone (asks for Face ID, Touch ID or the passcode). */
export async function setUpLock(): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge: random(32), rp: { name: 'Post' }, user: { id: random(16), name: 'post', displayName: 'Post' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000, attestation: 'none',
      },
    }) as PublicKeyCredential | null;
    if (!cred) return { ok: false, message: 'The phone did not make a key.' };
    localStorage.setItem(CRED, b64(cred.rawId));
    return { ok: true };
  } catch (e) { return { ok: false, message: reason(e) }; }
}

/** Asks the phone to prove it is you. True only after Face ID, Touch ID or the passcode has said yes. */
export async function unlockWithPhone(): Promise<{ ok: true } | { ok: false; message: string }> {
  let id: string | null = null;
  try { id = localStorage.getItem(CRED); } catch { /* none */ }
  if (!id) return { ok: false, message: 'This phone has no key for Post.' };
  try {
    const got = await navigator.credentials.get({ publicKey: { challenge: random(32), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60_000 } });
    return got ? { ok: true } : { ok: false, message: 'The phone did not answer.' };
  } catch (e) { return { ok: false, message: reason(e) }; }
}
