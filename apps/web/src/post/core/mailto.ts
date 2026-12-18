// A link to an address in a message ("mailto:ola@firma.no?subject=Hei") opens a new message in Post, not in whatever mail app the phone has.

export interface Mailto { to: string[]; cc: string[]; subject: string; body: string }

const dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
const ADDRESS = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,255}\.[^\s@<>()",;:]{2,63}$/;
const list = (s: string) => [...new Set(s.split(/[,;]/).map((x) => dec(x).trim().toLowerCase()).filter((x) => ADDRESS.test(x)))].slice(0, 20);

/** What a mailto: link asks for, or null when it is not one or names nobody. Only the parts a message has (to, cc, subject, body) are read. */
export function parseMailto(href: string): Mailto | null {
  const m = /^mailto:([^?]*)(?:\?(.*))?$/i.exec(href.trim());
  if (!m) return null;
  const q: Record<string, string> = {};
  for (const part of (m[2] ?? '').split('&')) {
    const eq = part.indexOf('=');
    if (eq > 0) { const k = part.slice(0, eq).toLowerCase(); if (!(k in q)) q[k] = part.slice(eq + 1); }
  }
  const to = [...list(m[1] ?? ''), ...list(q.to ?? '')];
  const cc = list(q.cc ?? '');
  if (!to.length && !cc.length) return null;
  return { to: [...new Set(to)], cc, subject: dec(q.subject ?? '').slice(0, 300), body: dec(q.body ?? '').slice(0, 4000) };
}
