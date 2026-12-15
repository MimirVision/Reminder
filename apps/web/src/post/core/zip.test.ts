import assert from 'node:assert/strict';
import { createCipheriv } from 'node:crypto';
import { test } from 'node:test';
import { aesEncryptor, aesWinZipCtr, crc32, zipList, zipLocked, zipRead, ZipError, type ZipEntry } from './zip.ts';

// Real zip files, made by Python's zipfile and pyzipper and by the `zip` program (ZipCrypto), so the tests check Post against other people's programs.
const PLAIN = 'UEsDBBQAAAAIAIBwj12hU0bjPAAAAJAGAAAJAAAAaGVsbG8udHh080jNyclXSCvKz1UIyC8u0VPwObwjL6+4OCezoEAhLb9IIT+7JD8ptUiPy2NU5ajKUZWjKkdVjqqkmUoAUEsDBBQAAAAIAIBwj10AAAAAAgAAAAAAAAAEAAAAc3ViLwMAUEsDBBQAAAAIAIBwj10T3lctMQEAACwBAAAMAAAAc3ViL2RhdGEuYmluASwB0/6lTcoYJTC7HW0TLN7WI3su2R4/ch/LGXEXRJTWSTydXDRgvjEgHmn+2qDu6LmZf1x8KZn9r+WTJTzWVK9N+tcUJ6Cus/7pIy+K8iEfnuSRxbEL7LVWO/web5NCfsvI/ilV5c2ORtyO1LfCdk0qWk12dwb4XYaQAkrWvaNAG+nIy8zJNfbNH2EiauFTOK4aNABNM7oNJGrATIGxuvI+O/nu9fefK0k0r4f1UgtpuUsNmC6Fu1W2cqhyY3rNdGb8tg4Oj/GEY7DksropcDR08GSsaPcA9bArPcZm9FveqizK7c0rUVdBDk3uSvKzT0MKBzRH3mNsDoBslXumhNZDH7Xq10JNCeFdAkxYSPI9H6b3Nh1/YY0VMucOIOKmZo3n9H6EZ+VG1T7I4qEle9tQSwECFAMUAAAACACAcI9doVNG4zwAAACQBgAACQAAAAAAAAAAAAAAgAEAAAAAaGVsbG8udHh0UEsBAhQDFAAAAAgAgHCPXQAAAAACAAAAAAAAAAQAAAAAAAAAAAAQAP1BYwAAAHN1Yi9QSwECFAMUAAAACACAcI9dE95XLTEBAAAsAQAADAAAAAAAAAAAAAAAgAGHAAAAc3ViL2RhdGEuYmluUEsFBgAAAAADAAMAowAAAOIBAAAAAA==';
const STORED = 'UEsDBBQAAAAAAIBwj121Aa8PCwAAAAsAAAAFAAAAYS50eHRzdG9yZWQgdGV4dFBLAQIUAxQAAAAAAIBwj121Aa8PCwAAAAsAAAAFAAAAAAAAAAAAAACAAQAAAABhLnR4dFBLBQYAAAAAAQABADMAAAAuAAAAAAA=';
const CRYPTO = 'UEsDBBQACQAIAIFwj12hU0bjSAAAAJAGAAAJABwAaGVsbG8udHh0VVQJAAPRSCFr0Ugha3V4CwABBAAAAAAEAAAAAKHLlSbrMX25mczmb3Bsq90It52/VykfMu99PBNeNGb+CyKyXyXSwOpP5QmNCnJEDO426iDL8Na6iAirssewAf7Kd2gJGPk9DVBLBwihU0bjSAAAAJAGAABQSwMECgAAAAAAgXCPXQAAAAAAAAAAAAAAAAQAHABzdWIvVVQJAAPRSCFr0Ugha3V4CwABBAAAAAAEAAAAAFBLAwQKAAkAAACBcI9dE95XLTgBAAAsAQAADAAcAHN1Yi9kYXRhLmJpblVUCQAD0Ugha9FIIWt1eAsAAQQAAAAABAAAAAC0cfHCSn31JP1PG2LYyFXsslHuX/Pd5ni3jTo8wvDgWdu+y8TSm7DjfVtmMvvorU6Uzbva57An7R64LWCyoXENGFLoicV4itCRTGllhP1V71oFQlq9hzzLy9zAN0N+Wt5KpSlBXLEGS1hFlZUYf1l96dldQoEl+i5rTWAfqz3Bsx4K8eO5/xpXB0EaGIRccDP55IBEXMPRr+OeqMnF7WpJdBGAVI9SM7hwqrL6CBUnxHQzPhJ5CAppb3AwWKMrmmYSWeDG5K27lrd7GlPs4B5p0RyS+aAGAVOQzDIpV5MEF3gQ5723UJV4CHRBbiGyZB7V1ER6DipHiECsinI1HO2x6upQEWVtrOCgXet74LAnCmyoCSW1VWZ3+qef1qR6yLx0RTw0PZTY+S0u9VZilF0CcfmCTwz7PthQSwcIE95XLTgBAAAsAQAAUEsBAh4DFAAJAAgAgXCPXaFTRuNIAAAAkAYAAAkAGAAAAAAAAQAAAKSBAAAAAGhlbGxvLnR4dFVUBQAD0Ugha3V4CwABBAAAAAAEAAAAAFBLAQIeAwoAAAAAAIFwj10AAAAAAAAAAAAAAAAEABgAAAAAAAAAEADtQZsAAABzdWIvVVQFAAPRSCFrdXgLAAEEAAAAAAQAAAAAUEsBAh4DCgAJAAAAgXCPXRPeVy04AQAALAEAAAwAGAAAAAAAAAAAAKSB2QAAAHN1Yi9kYXRhLmJpblVUBQAD0Ugha3V4CwABBAAAAAAEAAAAAFBLBQYAAAAAAwADAOsAAABnAgAAAAA=';
const AES128 = 'UEsDBBQAAQBjAIBwj10AAAAAUAAAAJAGAAAJAAsAaGVsbG8udHh0AZkHAAIAQUUBCACLowut4Npd8ez9380JiZc037aLYCrRaCM2xgQzTwYtddQahsh8FDEwrt/fXGHq0S2PMxil/2AG+ZAckrlyOns3liyODeOEDskr59k2As7kPFBLAwQUAAEAYwCAcI9dAAAAAEUBAAAsAQAADAALAHN1Yi9kYXRhLmJpbgGZBwACAEFFAQgAqFJQqmCbs+oLeo1XsAxrdqCU4xMXsx4G/heFaNLs1m/+Blc4CyyfPC0w9hGiNJ/PqHRwCS5LFeiO5GYgrnf6TfWLNVbuDgQk3/UfkUz6tkoS0YMmPcvRK4BerWclML299aSshQKmBF8ej3/S8RxEq+bgkEWaVIGlTsveFr6Uof1Q7xCz86v0pv2xcRgtaVVE3iyOHUzUHnT9gkUp6mP3GtnyHoaSUG8Agg9lIrcS7QGT+ows61HSiFVCsWIjvNQxdi1qoejeRdlFabUODw/ioGZ6e4iRwvJH2JkGx5rhm2jN3X6zDUNAe0UiFMovbzk4WcQBmLlMkucTsa0xwDUe184Y8itA454LbeJb+VXeiZ162C7BrUXzKd0ocHf36oK7Q9CgbPRhkNjN7ogc84cj5vwAdfD6Sh/gz6U86t+3RYD1RiktDFBLAQIUAxQAAQBjAIBwj10AAAAAUAAAAJAGAAAJAAsAAAAAAAAAAACAAQAAAABoZWxsby50eHQBmQcAAgBBRQEIAFBLAQIUAxQAAQBjAIBwj10AAAAARQEAACwBAAAMAAsAAAAAAAAAAACAAYIAAABzdWIvZGF0YS5iaW4BmQcAAgBBRQEIAFBLBQYAAAAAAgACAIcAAAD8AQAAAAA=';
const AES192 = 'UEsDBBQAAQBjAIBwj10AAAAAVAAAAJAGAAAJAAsAaGVsbG8udHh0AZkHAAIAQUUCCAAP0A/ygZ3dMxDI0Dis3fxXgd/EQdCg/vIsBNPtnLcmTAXi2OKdVU4Zy1fPHm+lUfLYxqwIV2ULijuRoGAEvOsjyeuvYsQ6q+SvCZkOq3EvVUh2rtBQSwMEFAABAGMAgHCPXQAAAABJAQAALAEAAAwACwBzdWIvZGF0YS5iaW4BmQcAAgBBRQIIAB3r4NHFbruLbU12m4V8xkLmdO53Ilnol5ADk14BNOYWD71fKadICrR4Fm1vXqKb7coQh5c8QWQXIA+as5/CYN5F4T3VRu/RIyDlOR604IyCQSChTRIYBLKi2M8OQiL6IX1cSz9kBk+Cw5EdOgDkyUKyRGUMSM3WnhnofYiS2byopNsYlSsnEGlZRUR2L3CXeMRgp8h1RCN0YCXeHeFTQiyuBwzJRXPyBitxIis28XkvwZoFvIGKtjmx1my4pAofaZUcL9v7TljhWc17i3pj1jzFJqN+x6q7nW1eVlpOqxHPVYQ+gV7tR5/31NpLuhloH8ST/fOn791VYCJnKh4iYw1hmRuRaFTAelue+JqqkB/fGbo6+P8bRj1QNuJVk3r/i9slNYQWZcgM3POS19Gn3UbuEZSKaGAiSCx5N9iRnV+ipFpt8MS689sPUEsBAhQDFAABAGMAgHCPXQAAAABUAAAAkAYAAAkACwAAAAAAAAAAAIABAAAAAGhlbGxvLnR4dAGZBwACAEFFAggAUEsBAhQDFAABAGMAgHCPXQAAAABJAQAALAEAAAwACwAAAAAAAAAAAIABhgAAAHN1Yi9kYXRhLmJpbgGZBwACAEFFAggAUEsFBgAAAAACAAIAhwAAAAQCAAAAAA==';
const AES256 = 'UEsDBBQAAQBjAIBwj10AAAAAWAAAAJAGAAAJAAsAaGVsbG8udHh0AZkHAAIAQUUDCABqUujNSpjWJGFCydYUIsTBML9SQ906sc7S3xYhxpfgYgQP3KmVCzjRb8CuH0GN3uRvwRMQvc0L/D3s4E/eFqkRNu0UaTbIGQgfMOmCcxa0/TEhWRdrTMf+UEsDBBQAAQBjAIBwj10AAAAATQEAACwBAAAMAAsAc3ViL2RhdGEuYmluAZkHAAIAQUUDCABXXYKaScU2zdKbaB3BoY3/neKS5p5M1JELzii1boKCMP8FdO6hwCFOAAo1Mkfl0J/OX4ofOjLhTYZRHqIdmpJaRgfACYZj/7MBr7R9T+VgWmzjJhR5plcEzBsDObFnrzwODtqSzM4vghgzJ37QjdUAKBH9MBQfvjkK7ro42+U0yRkMwe5tDD1c7aztY0VjCV6n/V4yix9OcOf32gFM3YXvsqDQ7G5/pfrfTk92ukzUBMDIk3QdGLFplPbhTxfFfFWbT8TWOtgsu2qa8BTJUHeM1FAw3Ropmv+2UqusShYfhrDq0YsBo+SGx00gEDLtZlhGxSEY/Gn0TIXFlnbieQY5HU6y6F+IdXbubCcIIFGpTrxZ/WEeJxVHv++sBDSNbqe8vHZJeJ3OsyaAb12sAbSv9sVRTdWk9Dbe+rLi0iaM1IUU33aXagXeQkMVoCxQSwECFAMUAAEAYwCAcI9dAAAAAFgAAACQBgAACQALAAAAAAAAAAAAgAEAAAAAaGVsbG8udHh0AZkHAAIAQUUDCABQSwECFAMUAAEAYwCAcI9dAAAAAE0BAAAsAQAADAALAAAAAAAAAAAAgAGKAAAAc3ViL2RhdGEuYmluAZkHAAIAQUUDCABQSwUGAAAAAAIAAgCHAAAADAIAAAAA';
const AESSTORED = 'UEsDBBQAAQBjAIBwj10AAAAAPQAAACEAAAAFAAsAcy50eHQBmQcAAgBBRQMAADiPu0JYat+hNuQQCUqeElJIWhdx/Qm8ZNVcrxsR4GhIe4uClLovpJCBjURHGvtG4xPtORv03LpOZv9xjMlQSwECFAMUAAEAYwCAcI9dAAAAAD0AAAAhAAAABQALAAAAAAAAAAAAgAEAAAAAcy50eHQBmQcAAgBBRQMAAFBLBQYAAAAAAQABAD4AAABrAAAAAAA=';

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
const TEXT = 'Hello from Post. Lønnsslipp for oktober.\n'.repeat(40);
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const find = (es: ZipEntry[], n: string) => es.find((e) => e.name === n)!;

test('the list of a zip: names, folders, sizes, locked or not', () => {
  const es = zipList(bytes(PLAIN));
  assert.deepEqual(es.map((e) => e.name), ['hello.txt', 'sub/', 'sub/data.bin']);
  assert.deepEqual(es.map((e) => e.dir), [false, true, false]);
  assert.equal(find(es, 'hello.txt').size, Buffer.byteLength(TEXT));
  assert.ok(find(es, 'hello.txt').packed < find(es, 'hello.txt').size);
  assert.equal(zipLocked(es), false);
  assert.equal(zipLocked(zipList(bytes(CRYPTO))), true);
  assert.ok(find(es, 'hello.txt').modified instanceof Date);
});

test('files come out of a zip that is not locked, stored or packed', async () => {
  const es = zipList(bytes(PLAIN));
  assert.equal(text(await zipRead(bytes(PLAIN), find(es, 'hello.txt'))), TEXT);
  assert.equal((await zipRead(bytes(PLAIN), find(es, 'sub/data.bin'))).length, 300);
  const st = zipList(bytes(STORED));
  assert.equal(text(await zipRead(bytes(STORED), st[0])), 'stored text');
});

test('the old way of locking (ZipCrypto): the right password opens it, a wrong or missing one does not', async () => {
  const b = bytes(CRYPTO), es = zipList(b);
  assert.equal(find(es, 'hello.txt').encrypted, true);
  assert.equal(text(await zipRead(b, find(es, 'hello.txt'), 'hemmelig')), TEXT);
  assert.equal((await zipRead(b, find(es, 'sub/data.bin'), 'hemmelig')).length, 300);
  await assert.rejects(zipRead(b, find(es, 'hello.txt'), 'feil'), (e: ZipError) => e.code === 'wrong-password');
  await assert.rejects(zipRead(b, find(es, 'hello.txt')), (e: ZipError) => e.code === 'password');
  for (const pw of ['hemmeligx', 'Hemmelig', ' hemmelig', 'a', 'æøå']) await assert.rejects(zipRead(b, find(es, 'hello.txt'), pw), (e: ZipError) => e.code === 'wrong-password');
});

test('the newer way of locking (AES-128, AES-192, AES-256), with a password that has æ, ø and å in it', async () => {
  for (const z of [AES128, AES192, AES256]) {
    const b = bytes(z), es = zipList(b);
    assert.equal(find(es, 'hello.txt').method, 99);
    assert.ok(find(es, 'hello.txt').aes);
    assert.equal(text(await zipRead(b, find(es, 'hello.txt'), 'hemmelig æøå')), TEXT);
    assert.equal((await zipRead(b, find(es, 'sub/data.bin'), 'hemmelig æøå')).length, 300);
    await assert.rejects(zipRead(b, find(es, 'hello.txt'), 'hemmelig'), (e: ZipError) => e.code === 'wrong-password');
    await assert.rejects(zipRead(b, find(es, 'hello.txt')), (e: ZipError) => e.code === 'password');
  }
  const s = bytes(AESSTORED);
  assert.equal(text(await zipRead(s, zipList(s)[0], 'pw')), 'x'.repeat(33));
});

test('a locked file that was changed on the way is refused, not shown', async () => {
  const b = bytes(AES256), es = zipList(b);
  const e = find(es, 'hello.txt');
  const bad = b.slice();
  bad[e.offset + 30 + 9 + 'hello.txt'.length + 30] ^= 1; // a byte inside the locked data (the local header has the name and an extra field of 11 bytes)
  await assert.rejects(zipRead(bad, e, 'hemmelig æøå'), (er: ZipError) => er.code === 'damaged');
});

test('AES here gives what the computer\'s own AES gives (128, 192 and 256-bit keys)', () => {
  for (const n of [16, 24, 32]) {
    const key = Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) & 0xff);
    const enc = aesEncryptor(key);
    for (let t = 0; t < 20; t++) {
      const block = Uint8Array.from({ length: 16 }, (_, i) => (i * 13 + t * 31) & 0xff);
      const mine = new Uint8Array(16); enc(block, mine);
      const real = createCipheriv(`aes-${n * 8}-ecb`, key, null).setAutoPadding(false).update(block);
      assert.deepEqual([...mine], [...real]);
    }
  }
  // the known test vector from the AES standard
  const key = Uint8Array.from(Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'));
  const out = new Uint8Array(16); aesEncryptor(key)(Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff', 'hex')), out);
  assert.equal(Buffer.from(out).toString('hex'), '69c4e0d86a7b0430d8cdb78070b4c55a');
  // the counter mode: 1, 2, 3 ... counting up from the first byte; applying it twice gives the data back
  const data = Uint8Array.from({ length: 100 }, (_, i) => i);
  assert.deepEqual([...aesWinZipCtr(key, aesWinZipCtr(key, data))], [...data]);
});

test('old zips with names in the old DOS letters (æ, ø, å) read right, and new ones in UTF-8 too', () => {
  const make = (raw: number[], utf8: boolean) => {
    const data = new TextEncoder().encode('x');
    const n = Uint8Array.from(raw);
    const lh = new Uint8Array(30 + n.length + 1);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(6, utf8 ? 0x800 : 0, true); dv.setUint32(14, crc32(data), true); dv.setUint32(18, 1, true); dv.setUint32(22, 1, true); dv.setUint16(26, n.length, true);
    lh.set(n, 30); lh.set(data, 30 + n.length);
    const cd = new Uint8Array(46 + n.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(8, utf8 ? 0x800 : 0, true); cv.setUint32(16, crc32(data), true); cv.setUint32(20, 1, true); cv.setUint32(24, 1, true); cv.setUint16(28, n.length, true); cv.setUint32(42, 0, true);
    cd.set(n, 46);
    const end = new Uint8Array(22); const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true); ev.setUint32(12, cd.length, true); ev.setUint32(16, lh.length, true);
    return Uint8Array.from([...lh, ...cd, ...end]);
  };
  // "blåbærsyltetøy.txt" in code page 850: å = 0x86, æ = 0x91, ø = 0x9b
  const dos = [...'bl'].map((c) => c.charCodeAt(0)).concat([0x86], [...'b'].map((c) => c.charCodeAt(0)), [0x91], [...'rsyltet'].map((c) => c.charCodeAt(0)), [0x9b], [...'y.txt'].map((c) => c.charCodeAt(0)));
  assert.equal(zipList(make(dos, false))[0].name, 'blåbærsyltetøy.txt');
  assert.equal(zipList(make([...new TextEncoder().encode('blåbærsyltetøy.txt')], true))[0].name, 'blåbærsyltetøy.txt');
  assert.equal(zipList(make([...new TextEncoder().encode('blåbærsyltetøy.txt')], false))[0].name, 'blåbærsyltetøy.txt');
});

test('things that are not zips, or are cut short, say so; hostile numbers do not hang', () => {
  assert.throws(() => zipList(new Uint8Array(0)), (e: ZipError) => e.code === 'not-zip');
  assert.throws(() => zipList(new TextEncoder().encode('%PDF-1.4 this is not a zip file at all, it is a pdf')), (e: ZipError) => e.code === 'not-zip');
  const b = bytes(PLAIN);
  assert.throws(() => zipList(b.subarray(0, b.length - 30)), (e: ZipError) => e.code === 'damaged' || e.code === 'not-zip');
  const lie = b.slice(); lie[lie.length - 12 + 0] = 0xff; // a central directory size that points past the end
  assert.throws(() => zipList(lie), (e: ZipError) => e.code === 'damaged');
  const t0 = Date.now();
  assert.throws(() => zipList(Uint8Array.from({ length: 200_000 }, (_, i) => (i % 3 === 0 ? 0x50 : i % 3 === 1 ? 0x4b : 5))), ZipError);
  assert.ok(Date.now() - t0 < 1000);
});
