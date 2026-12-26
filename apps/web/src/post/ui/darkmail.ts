import { darkSheet, darkStyle, groundOf, inkOf, isPaper, onDark, plainSheet, type Ground } from '../core/darkmail.ts';

// Whether a message is plain enough to be shown on the dark page, and the message as it should be there. The message is read into a document that is
// never shown (nothing in it loads or runs), looked through once, and written out again. A designed mail is left as its sender made it.

/** Bigger than this it is a design (or a very long history), and looking through it would take longer than it is worth. */
const MAX = 900_000;
const PAPER_INK = '#1E2430', PAPER_LINK = '#1F5FBF';

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/g, '').length;
const number = (v: string | null) => { const m = /^\s*(\d+)(?:\.\d+)?(?:px)?\s*$/i.exec(v ?? ''); return m ? Number(m[1]) : null; };

/** A picture that is part of how a mail is designed: one from the internet that is not a little icon. (A logo or two under a signature is not a design; three are.) */
function bigPicture(img: Element): boolean {
  if (!/^(?:https?:)?\/\//i.test(img.getAttribute('src') ?? '')) return false;
  const w = number(img.getAttribute('width')), h = number(img.getAttribute('height'));
  return !((w !== null && w <= 48) || (h !== null && h <= 48));
}

/** How many tables are inside each other at the deepest place. People put things in a table; only designs put tables in tables in tables. */
function depthOfTables(d: Document): number {
  let deepest = 0;
  for (const t of Array.from(d.querySelectorAll('table table table'))) {
    let n = 1;
    for (let p = t.parentElement; p; p = p.parentElement) if (p.tagName === 'TABLE') n++;
    deepest = Math.max(deepest, n);
    if (deepest >= 4) break;
  }
  return deepest;
}

/** The message for the dark page, or null when it should keep its own colours. */
export function plainOnDark(html: string, g: Ground): string | null {
  if (html.length > MAX || typeof DOMParser === 'undefined') return null;
  if (/\sbackground\s*=\s*["']?[^"'\s>]{4}/i.test(html) && /<(?:table|td|body|th|tr)\b[^>]{0,1000}\sbackground\s*=/i.test(html)) return null; // a picture behind the text
  let d: Document;
  try { d = new DOMParser().parseFromString(html, 'text/html'); } catch { return null; }
  const body = d.body;
  if (!body) return null;
  const sheets = Array.from(d.querySelectorAll('style'));
  if (!sheets.every((x) => plainSheet(x.textContent ?? ''))) return null;
  if (d.querySelector('meta[name="color-scheme" i], meta[name="supported-color-schemes" i]')) return null; // made with dark in mind, by its own designer
  if (d.querySelectorAll('table[role="presentation" i], table[role="none" i]').length > 1 || depthOfTables(d) >= 3) return null;
  if (Array.from(d.images).filter(bigPicture).length > 2) return null;

  const all = words(body);
  const inkFromSheets = sheets.some((x) => /(?:^|[{;\s])color\s*:/i.test(x.textContent ?? ''));
  let grounded = 0; // how much of the text stands on a ground of its own
  const todo: { el: Element; ink: string }[] = [{ el: body, ink: body.getAttribute('text') ?? PAPER_INK }];
  while (todo.length) {
    const { el, ink } = todo.pop()!;
    const style = el.getAttribute('style') ?? '';
    const bg = groundOf(style) ?? el.getAttribute('bgcolor') ?? '';
    const own = inkOf(style) ?? (el.tagName === 'FONT' ? el.getAttribute('color') : null) ?? (el.tagName === 'A' ? PAPER_LINK : null);
    if (/url\(/i.test(bg)) return null;
    if (!isPaper(bg)) {
      // A marking or a box of its own colour keeps everything as it was written, with the text colour it would have had on paper.
      if (el === body) return null;
      grounded += words(el);
      el.setAttribute('style', `${style}${style && !/;\s*$/.test(style) ? ';' : ''}${inkOf(style) ? '' : `color:${own ?? ink};`}`);
      for (const x of Array.from(el.querySelectorAll('*'))) {
        const st = x.getAttribute('style') ?? '';
        if (inkOf(st) || (x.tagName === 'FONT' && x.getAttribute('color'))) continue;
        if (x.tagName === 'A') x.setAttribute('style', `color:${PAPER_LINK};${st}`);
        else if (inkFromSheets || x.tagName === 'BLOCKQUOTE') x.setAttribute('style', `color:inherit;${st}`);
      }
      continue;
    }
    if (style) { const next = darkStyle(style, g); if (next.trim()) el.setAttribute('style', next); else el.removeAttribute('style'); }
    if (el.hasAttribute('bgcolor')) el.removeAttribute('bgcolor');
    if (el.hasAttribute('bordercolor')) el.setAttribute('bordercolor', g.line);
    const c = el.tagName === 'FONT' ? el.getAttribute('color') : null;
    if (c) el.setAttribute('color', onDark(c, g.bg));
    if (el === body) for (const a of ['text', 'link', 'vlink', 'alink']) body.removeAttribute(a);
    for (const child of Array.from(el.children)) if (child.tagName !== 'STYLE') todo.push({ el: child, ink: own ?? ink });
  }
  if (all > 0 && grounded / all > 0.35) return null;
  for (const x of sheets) x.textContent = darkSheet(x.textContent ?? '', g);
  return `${sheets.filter((x) => !body.contains(x)).map((x) => x.outerHTML).join('')}${body.outerHTML}`;
}

/** A picture with see-through parts (a logo in dark letters) was made for paper: it gets a white plate to stand on. Little icons and smileys do not. */
export function plates(d: Document): void {
  for (const img of Array.from(d.images)) if (img.complete && img.clientWidth > 40 && img.clientHeight > 20 && !img.style.backgroundColor) img.style.backgroundColor = '#fff';
}
