import { inflateSync } from 'fflate';

// Reading .zip files without a library for passwords: the list of what is inside, and each file taken out, with the password when it is
// locked. Both ways a zip is locked are handled: the old "ZipCrypto" (what Windows and most mail programs make) and WinZip's AES (what 7-Zip,
// WinZip and banks use). Nothing leaves the phone and nothing is written anywhere: files are taken out into memory only.

export type ZipProblem = 'not-zip' | 'password' | 'wrong-password' | 'unsupported' | 'damaged' | 'too-big';

export class ZipError extends Error {
  readonly code: ZipProblem;
  constructor(code: ZipProblem, message: string) { super(message); this.name = 'ZipError'; this.code = code; }
}

export interface ZipEntry {
  index: number;
  /** The path inside the zip, with forward slashes. */
  name: string;
  dir: boolean;
  /** Size when unpacked, in bytes. */
  size: number;
  /** Size inside the zip. */
  packed: number;
  encrypted: boolean;
  modified: Date | null;
  method: number;
  flags: number;
  crc: number;
  offset: number;
  time: number;
  /** For AES-locked files: 1 = AES-128, 2 = AES-192, 3 = AES-256; and how it was packed before it was locked. */
  aes?: { strength: number; method: number; version: number };
}

/** The most a single file taken out of a zip may be, and how many entries a list shows: a small file that unpacks to gigabytes must not fill the phone. */
export const MAX_UNPACKED = 120_000_000;
export const MAX_ENTRIES = 5000;

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u64 = (b: Uint8Array, o: number) => u32(b, o) + u32(b, o + 4) * 4294967296;

// ---- CRC-32 ---------------------------------------------------------------------------------------------------------------------------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- names ----------------------------------------------------------------------------------------------------------------------------

// Zips made on Windows before names were UTF-8 use the old DOS letters (code page 850 in Western Europe): æ, ø and å must come out right.
const CP850_HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';

function decodeName(raw: Uint8Array, utf8Flag: boolean): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { /* not UTF-8: the old letters below */ }
  if (utf8Flag) return new TextDecoder('utf-8').decode(raw);
  let s = '';
  for (const b of raw) s += b < 0x80 ? String.fromCharCode(b) : CP850_HIGH[b - 0x80];
  return s;
}

function dosDate(date: number, time: number): Date | null {
  if (!date) return null;
  const d = new Date((date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ---- the list ---------------------------------------------------------------------------------------------------------------------------

/** What is inside the zip. Throws `not-zip` for anything else, and `damaged` for a zip that stops short. */
export function zipList(bytes: Uint8Array): ZipEntry[] {
  if (bytes.length < 22) throw new ZipError('not-zip', 'This is not a zip file.');
  // The end-of-archive record is the last thing in the file (a comment of up to 64 KB may follow it).
  let eocd = -1;
  for (let i = bytes.length - 22, stop = Math.max(0, bytes.length - 22 - 65535); i >= stop; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 5 && bytes[i + 3] === 6) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipError(bytes[0] === 0x50 && bytes[1] === 0x4b ? 'damaged' : 'not-zip', bytes[0] === 0x50 && bytes[1] === 0x4b ? 'This zip file is cut short or damaged.' : 'This is not a zip file.');
  let count = u16(bytes, eocd + 10);
  let cdSize = u32(bytes, eocd + 12);
  let cdOffset = u32(bytes, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    // zip64: the real numbers are in a record of their own, found through the small locator just before the end record
    const loc = eocd - 20;
    if (loc >= 0 && u32(bytes, loc) === 0x07064b50) {
      const z = u64(bytes, loc + 8);
      if (z + 56 <= bytes.length && u32(bytes, z) === 0x06064b50) { count = u64(bytes, z + 32); cdSize = u64(bytes, z + 40); cdOffset = u64(bytes, z + 48); }
    }
  }
  if (cdOffset + cdSize > bytes.length || count > MAX_ENTRIES * 20) throw new ZipError('damaged', 'This zip file is cut short or damaged.');
  const out: ZipEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < count && out.length < MAX_ENTRIES; i++) {
    if (p + 46 > bytes.length || u32(bytes, p) !== 0x02014b50) throw new ZipError('damaged', 'This zip file is cut short or damaged.');
    const flags = u16(bytes, p + 8), method = u16(bytes, p + 10), time = u16(bytes, p + 12), date = u16(bytes, p + 14);
    let packed = u32(bytes, p + 20), size = u32(bytes, p + 24), offset = u32(bytes, p + 42);
    const nameLen = u16(bytes, p + 28), extraLen = u16(bytes, p + 30), commentLen = u16(bytes, p + 32);
    if (p + 46 + nameLen + extraLen > bytes.length) throw new ZipError('damaged', 'This zip file is cut short or damaged.');
    const name = decodeName(bytes.subarray(p + 46, p + 46 + nameLen), !!(flags & 0x800)).replace(/\\/g, '/');
    let aes: ZipEntry['aes'];
    // the extra fields: zip64 sizes (when a number did not fit) and the AES description
    for (let e = p + 46 + nameLen, end = e + extraLen; e + 4 <= end;) {
      const id = u16(bytes, e), len = u16(bytes, e + 2), at = e + 4;
      if (id === 0x0001) {
        let q = at;
        if (size === 0xffffffff && q + 8 <= at + len) { size = u64(bytes, q); q += 8; }
        if (packed === 0xffffffff && q + 8 <= at + len) { packed = u64(bytes, q); q += 8; }
        if (offset === 0xffffffff && q + 8 <= at + len) { offset = u64(bytes, q); }
      } else if (id === 0x9901 && len >= 7) {
        aes = { version: u16(bytes, at), strength: bytes[at + 4], method: u16(bytes, at + 5) };
      }
      e = at + len;
    }
    out.push({ index: out.length, name, dir: name.endsWith('/'), size, packed, encrypted: !!(flags & 1), modified: dosDate(date, time), method, flags, crc: u32(bytes, p + 16), offset, time, ...(aes ? { aes } : {}) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** True when at least one file in the list needs a password. */
export const zipLocked = (entries: ZipEntry[]) => entries.some((e) => e.encrypted && !e.dir);

// ---- taking a file out --------------------------------------------------------------------------------------------------------------------

function dataOf(bytes: Uint8Array, e: ZipEntry): Uint8Array {
  const o = e.offset;
  if (o + 30 > bytes.length || u32(bytes, o) !== 0x04034b50) throw new ZipError('damaged', 'This zip file is cut short or damaged.');
  const start = o + 30 + u16(bytes, o + 26) + u16(bytes, o + 28);
  if (start + e.packed > bytes.length) throw new ZipError('damaged', 'This zip file is cut short or damaged.');
  return bytes.subarray(start, start + e.packed);
}

function unpack(data: Uint8Array, method: number, size: number): Uint8Array {
  if (method === 0) return data;
  if (method !== 8) throw new ZipError('unsupported', 'Post cannot unpack this kind of zip file.');
  let out: Uint8Array;
  try { out = inflateSync(data); } catch { throw new ZipError('damaged', 'This file inside the zip is damaged.'); }
  if (out.length > MAX_UNPACKED) throw new ZipError('too-big', 'This file is too big to open here. Save the zip and open it on a computer.');
  void size;
  return out;
}

// ZipCrypto, the old way: three numbers that are stirred by every byte of the password and then by every byte of the file.
function zipCryptoOpen(data: Uint8Array, password: Uint8Array, check: number[]): Uint8Array | null {
  let k0 = 0x12345678, k1 = 0x23456789, k2 = 0x34567890;
  const update = (c: number) => {
    k0 = (CRC[(k0 ^ c) & 0xff] ^ (k0 >>> 8)) >>> 0;
    k1 = (Math.imul((k1 + (k0 & 0xff)) >>> 0, 134775813) + 1) >>> 0;
    k2 = (CRC[(k2 ^ (k1 >>> 24)) & 0xff] ^ (k2 >>> 8)) >>> 0;
  };
  for (const b of password) update(b);
  const out = new Uint8Array(data.length - 12);
  for (let i = 0; i < data.length; i++) {
    const t = (k2 | 2) & 0xffff;
    const c = data[i] ^ (((t * (t ^ 1)) >>> 8) & 0xff);
    update(c);
    if (i < 12) { if (i === 11 && !check.includes(c)) return null; } else out[i - 12] = c;
  }
  return out;
}

// AES for WinZip's locked files: a small block cipher, because the counter mode WinZip uses (a counter that counts up from the first byte)
// is not what the browser's own AES offers. Checked against the browser's AES in the tests.
const SBOX = (() => {
  const s = new Uint8Array(256);
  let p = 1, q = 1;
  const rot = (x: number, n: number) => ((x << n) | (x >> (8 - n))) & 0xff;
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 0xff;
    q ^= q << 1; q &= 0xff; q ^= q << 2; q &= 0xff; q ^= q << 4; q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    s[p] = (q ^ rot(q, 1) ^ rot(q, 2) ^ rot(q, 3) ^ rot(q, 4) ^ 0x63) & 0xff;
  } while (p !== 1);
  s[0] = 0x63;
  return s;
})();

const xtime = (x: number) => ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;

export function aesEncryptor(key: Uint8Array): (block: Uint8Array, out: Uint8Array) => void {
  const nk = key.length / 4, rounds = nk + 6;
  if (![4, 6, 8].includes(nk)) throw new Error('AES key must be 16, 24 or 32 bytes');
  const w = new Uint8Array(16 * (rounds + 1));
  w.set(key);
  let rcon = 1;
  for (let i = nk; i < 4 * (rounds + 1); i++) {
    let t0 = w[4 * (i - 1)], t1 = w[4 * (i - 1) + 1], t2 = w[4 * (i - 1) + 2], t3 = w[4 * (i - 1) + 3];
    if (i % nk === 0) { [t0, t1, t2, t3] = [SBOX[t1] ^ rcon, SBOX[t2], SBOX[t3], SBOX[t0]]; rcon = xtime(rcon); }
    else if (nk > 6 && i % nk === 4) { t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3]; }
    w[4 * i] = w[4 * (i - nk)] ^ t0; w[4 * i + 1] = w[4 * (i - nk) + 1] ^ t1; w[4 * i + 2] = w[4 * (i - nk) + 2] ^ t2; w[4 * i + 3] = w[4 * (i - nk) + 3] ^ t3;
  }
  const s = new Uint8Array(16), t = new Uint8Array(16);
  return (block, out) => {
    for (let i = 0; i < 16; i++) s[i] = block[i] ^ w[i];
    for (let r = 1; r <= rounds; r++) {
      // substitute and shift the rows (column-major state: byte i of row r lives at 4*c + r)
      for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[4 * c + row] = SBOX[s[4 * ((c + row) & 3) + row]];
      if (r < rounds) {
        for (let c = 0; c < 4; c++) {
          const a0 = t[4 * c], a1 = t[4 * c + 1], a2 = t[4 * c + 2], a3 = t[4 * c + 3];
          const all = a0 ^ a1 ^ a2 ^ a3;
          s[4 * c] = a0 ^ all ^ xtime(a0 ^ a1);
          s[4 * c + 1] = a1 ^ all ^ xtime(a1 ^ a2);
          s[4 * c + 2] = a2 ^ all ^ xtime(a2 ^ a3);
          s[4 * c + 3] = a3 ^ all ^ xtime(a3 ^ a0);
        }
      } else s.set(t);
      for (let i = 0; i < 16; i++) s[i] ^= w[16 * r + i];
    }
    out.set(s);
  };
}

/** WinZip's counter mode: block number 1, 2, 3 ... written as a little-endian number, each block encrypted and its result added (xor) to the data. */
export function aesWinZipCtr(key: Uint8Array, data: Uint8Array): Uint8Array {
  const enc = aesEncryptor(key);
  const out = new Uint8Array(data.length), ctr = new Uint8Array(16), ks = new Uint8Array(16);
  for (let i = 0, n = 1; i < data.length; i += 16, n++) {
    ctr[0] = n & 0xff; ctr[1] = (n >>> 8) & 0xff; ctr[2] = (n >>> 16) & 0xff; ctr[3] = (n >>> 24) & 0xff;
    enc(ctr, ks);
    const end = Math.min(16, data.length - i);
    for (let j = 0; j < end; j++) out[i + j] = data[i + j] ^ ks[j];
  }
  return out;
}

const subtle = () => { const s = globalThis.crypto?.subtle; if (!s) throw new ZipError('unsupported', 'This browser cannot unlock zip files.'); return s; };

async function aesOpen(data: Uint8Array, password: string, e: ZipEntry): Promise<Uint8Array> {
  const strength = e.aes!.strength;
  if (strength < 1 || strength > 3) throw new ZipError('unsupported', 'Post cannot unlock this kind of zip file.');
  const salt = [8, 12, 16][strength - 1], keyLen = [16, 24, 32][strength - 1];
  if (data.length < salt + 2 + 10) throw new ZipError('damaged', 'This file inside the zip is damaged.');
  const s = subtle();
  const base = await s.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await s.deriveBits({ name: 'PBKDF2', hash: 'SHA-1', salt: data.subarray(0, salt) as BufferSource, iterations: 1000 }, base, (2 * keyLen + 2) * 8));
  if (bits[2 * keyLen] !== data[salt] || bits[2 * keyLen + 1] !== data[salt + 1]) throw new ZipError('wrong-password', 'That password is not right.');
  const cipher = data.subarray(salt + 2, data.length - 10);
  const mac = await s.importKey('raw', bits.subarray(keyLen, 2 * keyLen) as BufferSource, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await s.sign('HMAC', mac, cipher as BufferSource));
  const auth = data.subarray(data.length - 10);
  for (let i = 0; i < 10; i++) if (sig[i] !== auth[i]) throw new ZipError('damaged', 'This file inside the zip is damaged.');
  return aesWinZipCtr(bits.subarray(0, keyLen), cipher);
}

/**
 * One file out of the zip. A locked file needs `password`: without one this throws `password`, with a wrong one `wrong-password`.
 * Whatever comes out has been checked against the zip's own checksum, so a wrong password can never give back garbage.
 */
export async function zipRead(bytes: Uint8Array, e: ZipEntry, password = ''): Promise<Uint8Array> {
  if (e.dir) return new Uint8Array(0);
  if (e.size > MAX_UNPACKED) throw new ZipError('too-big', 'This file is too big to open here. Save the zip and open it on a computer.');
  const data = dataOf(bytes, e);
  if (!e.encrypted) {
    const out = unpack(data, e.method, e.size);
    if (crc32(out) !== e.crc) throw new ZipError('damaged', 'This file inside the zip is damaged.');
    return out;
  }
  if (!password) throw new ZipError('password', 'This file is locked with a password.');
  if (e.method === 99 && e.aes) {
    const plain = await aesOpen(data, password, e);
    const out = unpack(plain, e.aes.method, e.size);
    if (e.aes.version === 1 && crc32(out) !== e.crc) throw new ZipError('damaged', 'This file inside the zip is damaged.');
    return out;
  }
  if (data.length < 12) throw new ZipError('damaged', 'This file inside the zip is damaged.');
  // The twelfth byte of the lock header repeats one byte of the file's checksum (or of its time, when the checksum was not known yet): a quick check of the password.
  const check = [e.crc >>> 24, (e.time >>> 8) & 0xff];
  const utf8 = new TextEncoder().encode(password);
  const latin = Uint8Array.from(Array.from(password, (ch) => ch.charCodeAt(0) & 0xff));
  for (const pw of [utf8, ...(latin.length === utf8.length && latin.every((b, i) => b === utf8[i]) ? [] : [latin])]) {
    const plain = zipCryptoOpen(data, pw, check);
    if (!plain) continue;
    try { const out = unpack(plain, e.method, e.size); if (crc32(out) === e.crc) return out; } catch { /* a wrong password that passed the quick check */ }
  }
  throw new ZipError('wrong-password', 'That password is not right.');
}
