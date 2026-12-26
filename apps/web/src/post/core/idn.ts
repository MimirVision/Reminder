// Web addresses with letters outside a-z. In a mail they are written "xn--blbr-roah.no"; this reads them back ("blåbær.no"), and tells an ordinary
// European name from one made of another alphabet's letters that only look ordinary ("pаypal.com" with a Cyrillic а). Pure, so it is tested in Node.

/** One part of an address, read back from the way it is written on the wire (punycode, RFC 3492). Anything that is not such a part comes back as it was. */
function readLabel(label: string): string {
  if (!/^xn--/i.test(label) || label.length > 63) return label;
  const code = label.slice(4).toLowerCase();
  const cut = code.lastIndexOf('-');
  const out = cut > 0 ? Array.from(code.slice(0, cut), (c) => c.codePointAt(0)!) : [];
  let n = 128, i = 0, bias = 72;
  for (let at = cut > 0 ? cut + 1 : 0; at < code.length;) {
    const old = i;
    for (let w = 1, k = 36; ; k += 36) {
      const c = code.charCodeAt(at++);
      const d = c >= 48 && c <= 57 ? c - 22 : c >= 97 && c <= 122 ? c - 97 : 36;
      if (d >= 36) return label; // broken: shown as written
      i += d * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (d < t) break;
      w *= 36 - t;
    }
    const len = out.length + 1;
    let delta = old === 0 ? Math.floor((i - old) / 700) : (i - old) >> 1;
    delta += Math.floor(delta / len);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10ffff) return label;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

/** The address as a person would write it: "blåbær.no" for "xn--blbr-roah.no". */
export const readable = (host: string): string => host.split('.').map(readLabel).join('.');

/** Whether the address has letters of another alphabet (Cyrillic, Greek ...). Ordinary European letters (æ, ø, å, ü, é) are not that. */
export const foreignLetters = (host: string): boolean => /[^\p{Script=Latin}\p{Nd}\-._]/u.test(readable(host));

const FOLD: Record<string, string> = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ı: 'i', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ɑ: 'a', ɡ: 'g' };
/** The nearest plain a-z spelling: "blåbær" is "blabaer", "páypal" is "paypal". */
export const plainLetters = (s: string): string => s.toLowerCase().replace(/[øæœßıłđðþɑɡ]/g, (c) => FOLD[c]).normalize('NFD').replace(/\p{M}/gu, '');
