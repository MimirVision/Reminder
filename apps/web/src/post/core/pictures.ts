import { fileKind, mimeOf } from './files.ts';
import { toBase64 } from './graph.ts';
import { cidKey } from './html.ts';
import type { AttachmentRef } from './types.ts';

// The pictures that sit inside a message's text (a logo, a photo pasted into the mail, a whole newsletter that is one picture). The text
// points at them with `cid:`; each one is an attachment that is fetched and put in place. Everything that decides which attachments are
// fetched, how big they may be and what a picture that is too big becomes lives here, so it can be tested without a browser.

/** What the list of attachments says is the biggest picture worth fetching. */
export const MAX_PICTURE = 15_000_000;
/** A picture bigger than this is drawn smaller first (a photo from a phone is 3 to 12 MB; a screen needs a fraction of that). */
export const SHRINK_ABOVE = 1_500_000;
/** A picture that cannot be drawn smaller is still used as it is, up to this size. */
export const MAX_AS_IS = 6_000_000;
/** All the pictures of one message together, as bytes after shrinking. */
export const MAX_TOTAL = 24_000_000;
/** How many attachments are looked at for one message. */
export const MAX_LOOKED_AT = 24;

/** Types a browser may not be able to draw: a picture of these is only used when it could be turned into a JPEG. */
const NEEDS_CONVERT = /^image\/(heic|heif|tiff?|x-tiff|avif)$/;

export interface Fetched { name: string; contentType: string; bytes: Uint8Array; cid?: string }
export interface Shrunk { bytes: Uint8Array; type: string }
export interface Pictures {
  /** The data address of each picture, by its (plain) content id. */
  cids: Record<string, string>;
  /** Which attachment each content id came from, so a tap on the picture can open the real file. */
  from: Record<string, string>;
  /** Pictures the text points at that could not be fetched (not found pictures are not counted: there is nothing to try again). */
  failed: number;
}

/** Which attachments may be pictures the text points at, the likeliest first (a name that appears in a reference). */
export function pictureCandidates(attachments: AttachmentRef[], refs: Set<string>): AttachmentRef[] {
  const maybe = attachments.filter((a) => (a.kind ?? 'file') === 'file' && (a.inline || fileKind(a.name, a.contentType) === 'image') && a.size <= MAX_PICTURE);
  const named = (a: AttachmentRef) => { const n = a.name.toLowerCase(); if (!n) return false; for (const r of refs) if (r.includes(n) || n.includes(r)) return true; return false; };
  return [...maybe.filter(named), ...maybe.filter((a) => !named(a))].slice(0, MAX_LOOKED_AT);
}

/**
 * Fetches the pictures the text points at. `fetchOne` reads one attachment with its content id; `shrink` draws a big picture smaller (or
 * returns null when it cannot). One failing attachment never stops the others. Three are fetched at a time.
 */
export async function loadPictures(o: {
  attachments: AttachmentRef[]; refs: Set<string>;
  fetchOne: (id: string) => Promise<Fetched>;
  shrink: (bytes: Uint8Array, type: string) => Promise<Shrunk | null>;
  isCancelled?: () => boolean;
}): Promise<Pictures> {
  const out: Pictures = { cids: {}, from: {}, failed: 0 };
  const todo = pictureCandidates(o.attachments, o.refs);
  let total = 0;
  const one = async (a: AttachmentRef) => {
    let f: Fetched;
    try { f = await o.fetchOne(a.id); } catch { out.failed++; return; }
    const key = f.cid ? cidKey(f.cid) : '';
    if (!key || !o.refs.has(key) || out.cids[key]) return;
    let type = mimeOf(f.name || a.name, f.contentType || a.contentType);
    if (!type.startsWith('image/') || type === 'image/svg+xml') return;
    let bytes = f.bytes;
    if (!bytes.byteLength) return;
    const mustConvert = NEEDS_CONVERT.test(type);
    if ((bytes.byteLength > SHRINK_ABOVE && type !== 'image/gif') || mustConvert) {
      let small: Shrunk | null = null;
      try { small = await o.shrink(bytes, type); } catch { small = null; }
      if (small) { bytes = small.bytes; type = small.type; }
      else if (mustConvert || bytes.byteLength > MAX_AS_IS) return; // stays an attachment in the list, to open or save
    }
    if (total + bytes.byteLength > MAX_TOTAL) return;
    total += bytes.byteLength;
    out.cids[key] = `data:${type};base64,${toBase64(bytes)}`;
    out.from[key] = a.id;
  };
  let next = 0;
  const worker = async () => { while (next < todo.length && !o.isCancelled?.()) await one(todo[next++]); };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}
