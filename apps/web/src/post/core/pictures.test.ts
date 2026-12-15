import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPictures, MAX_AS_IS, MAX_LOOKED_AT, MAX_PICTURE, pictureCandidates, SHRINK_ABOVE, type Fetched } from './pictures.ts';
import type { AttachmentRef } from './types.ts';

const att = (id: string, name: string, o: Partial<AttachmentRef> = {}): AttachmentRef => ({ id, name, size: 1000, contentType: 'image/png', inline: true, ...o });
const bytes = (n: number) => new Uint8Array(n).fill(65);
const dataOf = (uri: string) => atob(uri.split(',')[1]);

function server(files: Record<string, Fetched | Error>) {
  const log: string[] = [];
  return { log, fetchOne: async (id: string) => { log.push(id); const f = files[id]; if (!f) throw new Error('404'); if (f instanceof Error) throw f; return f; } };
}
const noShrink = async () => null;

test('which attachments could be the pictures a text points at', () => {
  const refs = new Set(['image001.png@01d']);
  const list = [
    att('a', 'report.pdf', { inline: false, contentType: 'application/pdf' }),
    att('b', 'photo.jpg', { inline: false, contentType: 'image/jpeg' }),
    att('c', 'image001.png'),
    att('d', 'logo', { contentType: 'application/octet-stream' }),
    att('e', 'huge.jpg', { size: MAX_PICTURE + 1 }),
    att('f', 'mail', { kind: 'item', inline: false, contentType: '' }),
    att('g', 'link', { kind: 'link', inline: true, contentType: '' }),
  ];
  assert.deepEqual(pictureCandidates(list, refs).map((a) => a.id), ['c', 'b', 'd']);
  assert.equal(pictureCandidates(Array.from({ length: 60 }, (_, i) => att(String(i), `p${i}.png`)), refs).length, MAX_LOOKED_AT);
});

test('a picture the text points at is put in place, whether Outlook calls it inline or not, and whatever its type says', async () => {
  const s = server({
    a: { name: 'one.png', contentType: 'image/png', bytes: bytes(10), cid: 'one@x' },
    b: { name: 'two.jpg', contentType: 'application/octet-stream', bytes: bytes(20), cid: 'two@x' },
    c: { name: 'three.gif', contentType: 'image/gif', bytes: bytes(30), cid: 'unrelated@x' },
  });
  const r = await loadPictures({ attachments: [att('a', 'one.png'), att('b', 'two.jpg', { inline: false, contentType: 'application/octet-stream' }), att('c', 'three.gif')], refs: new Set(['one@x', 'two@x']), fetchOne: s.fetchOne, shrink: noShrink });
  assert.deepEqual(Object.keys(r.cids).sort(), ['one@x', 'two@x']);
  assert.match(r.cids['one@x'], /^data:image\/png;base64,/);
  assert.match(r.cids['two@x'], /^data:image\/jpeg;base64,/);
  assert.deepEqual(r.from, { 'one@x': 'a', 'two@x': 'b' });
  assert.equal(r.failed, 0);
});

test('a content id written with brackets, capitals or %-codes still meets its picture', async () => {
  const s = server({ a: { name: 'x.png', contentType: 'image/png', bytes: bytes(5), cid: '<Logo@Firma.NO>' } });
  const r = await loadPictures({ attachments: [att('a', 'x.png')], refs: new Set(['logo@firma.no']), fetchOne: s.fetchOne, shrink: noShrink });
  assert.deepEqual(Object.keys(r.cids), ['logo@firma.no']);
});

test('a big photo is drawn smaller first; one that cannot be is used as it is up to a limit, and left as an attachment beyond it', async () => {
  const big = bytes(SHRINK_ABOVE + 1), huge = bytes(MAX_AS_IS + 1);
  const s = server({
    a: { name: 'a.jpg', contentType: 'image/jpeg', bytes: big, cid: 'a' },
    b: { name: 'b.jpg', contentType: 'image/jpeg', bytes: big, cid: 'b' },
    c: { name: 'c.jpg', contentType: 'image/jpeg', bytes: huge, cid: 'c' },
  });
  const shrunk: number[] = [];
  const shrink = async (b: Uint8Array) => { shrunk.push(b.byteLength); return b === big && shrunk.length === 1 ? { bytes: bytes(100), type: 'image/jpeg' } : null; };
  const r = await loadPictures({ attachments: [att('a', 'a.jpg'), att('b', 'b.jpg'), att('c', 'c.jpg')], refs: new Set(['a', 'b', 'c']), fetchOne: s.fetchOne, shrink });
  assert.equal(dataOf(r.cids.a).length, 100);          // drawn smaller
  assert.equal(dataOf(r.cids.b).length, big.byteLength); // could not be drawn smaller, but is not too big to show
  assert.equal(r.cids.c, undefined);                   // too big to show as it is: stays in the list of files
});

test('pictures a browser may not draw (iPhone HEIC) are only used when they could be turned into a JPEG', async () => {
  const s = server({ a: { name: 'IMG_1.HEIC', contentType: 'image/heic', bytes: bytes(500), cid: 'a' }, b: { name: 'IMG_2.HEIC', contentType: 'image/heic', bytes: bytes(500), cid: 'b' } });
  let n = 0;
  const shrink = async () => (++n === 1 ? { bytes: bytes(50), type: 'image/jpeg' } : null);
  const r = await loadPictures({ attachments: [att('a', 'IMG_1.HEIC', { contentType: 'image/heic' }), att('b', 'IMG_2.HEIC', { contentType: 'image/heic' })], refs: new Set(['a', 'b']), fetchOne: s.fetchOne, shrink });
  assert.match(r.cids.a, /^data:image\/jpeg;/);
  assert.equal(r.cids.b, undefined);
});

test('a picture that cannot be fetched is counted so it can be tried again, and never stops the others; svg is left alone', async () => {
  const s = server({ a: new Error('network'), b: { name: 'b.png', contentType: 'image/png', bytes: bytes(5), cid: 'b' }, c: { name: 'c.svg', contentType: 'image/svg+xml', bytes: bytes(5), cid: 'c' } });
  const r = await loadPictures({ attachments: [att('a', 'a.png'), att('b', 'b.png'), att('c', 'c.svg', { contentType: 'image/svg+xml' })], refs: new Set(['a', 'b', 'c']), fetchOne: s.fetchOne, shrink: noShrink });
  assert.deepEqual(Object.keys(r.cids), ['b']);
  assert.equal(r.failed, 1);
});

test('nothing is fetched when the text points at no picture; and many pictures stay inside the total limit', async () => {
  const s = server({});
  assert.deepEqual((await loadPictures({ attachments: [att('a', 'a.png')], refs: new Set(), fetchOne: s.fetchOne, shrink: noShrink })).cids, {});
  const files: Record<string, Fetched> = {}; const list: AttachmentRef[] = []; const refs = new Set<string>();
  for (let i = 0; i < 20; i++) { files[`p${i}`] = { name: `p${i}.png`, contentType: 'image/png', bytes: bytes(1_400_000), cid: `c${i}` }; list.push(att(`p${i}`, `p${i}.png`)); refs.add(`c${i}`); }
  const r = await loadPictures({ attachments: list, refs, fetchOne: server(files).fetchOne, shrink: noShrink });
  assert.equal(Object.keys(r.cids).length, 17); // 17 × 1.4 MB fits in 24 MB, an 18th does not
});
