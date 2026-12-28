// Turns a message body into something safe to show. Defence in depth: (1) the iframe it goes in is sandboxed with NO scripts, (2) a
// Content-Security-Policy inside the page allows no scripts and, by default, no remote images (which is what tracking pixels are),
// (3) the obvious dangerous tags are removed here too.

import type { Ground } from './darkmail.ts';
import { fontTagRules, grown, scaleText } from './textsize.ts';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function textToHtml(text: string, o: { collapseQuotes?: boolean } = {}): string {
  const safe = o.collapseQuotes ? foldQuotedLines(escapeHtml(text)) : escapeHtml(text);
  // A link ends at a space, or at the escaped < > or " that wrap it in plain-text mail (<https://x.no/p> or "https://x.no/p"): those are not part of the address.
  return safe.replace(/https?:\/\/(?:(?!&(?:lt|gt|quot);)[^\s<])+/g, (u) => {
    let url = u;
    // Punctuation that belongs to the sentence, and a closing bracket the address did not open, stay outside the link.
    for (;;) {
      const last = url[url.length - 1];
      const open = (url.match(/\(/g) ?? []).length, close = (url.match(/\)/g) ?? []).length;
      if (/[.,;:!?'\]]/.test(last) || (last === ')' && close > open)) url = url.slice(0, -1); else break;
    }
    return url.length > 8 ? `<a href="${url}">${url}</a>${u.slice(url.length)}` : u;
  }).replace(/\r?\n/g, '<br>').replace(/<br>(?=<details)|(<\/details>)<br>/g, '$1');
}

/** One picture tag, read no further than this (real ones are far shorter). */
const IMG_TAG = /<img\b[^>]{0,2000}>/gi;

/** A picture tag that says it is one or two pixels wide or high: a tracking pixel or a spacer. */
function isTinyPicture(tag: string): boolean {
  return [/\bwidth\s*=\s*["']?(\d+)(?!\d|%)/i, /\bheight\s*=\s*["']?(\d+)(?!\d|%)/i, /(?:[;"'\s])width\s*:\s*(\d+)px/i, /(?:[;"'\s])height\s*:\s*(\d+)px/i].some((r) => { const v = r.exec(tag); return !!v && Number(v[1]) <= 2; });
}

/** True if the message pulls pictures from the internet (so the "load images" bar is worth showing). */
export function hasRemoteImages(html: string): boolean {
  // Tag by tag, with a bound on how far a tag is followed: a hostile message of thousands of unfinished tags must not make this slow.
  // A tracking pixel (one or two pixels wide or high) hides nothing anyone could look at, so it alone is no reason to ask about images.
  for (const tag of html.match(IMG_TAG) ?? []) if (/\bsrc\s*=\s*["']?(?:https?:)?\/\//i.test(tag) && !isTinyPicture(tag)) return true;
  return /url\(\s*["']?(?:https?:)?\/\//i.test(html) || /\bbackground\s*=\s*["']?(?:https?:)?\/\//i.test(html);
}

/**
 * Makes picture addresses loadable from inside the frame: a `//host/pic.png` address would be read against about:srcdoc and never load, and
 * a plain `http:` one is refused as mixed content on this https page. Both become `https:`. Only picture attributes and url(...) are touched.
 */
export function fixPictureUrls(html: string): string {
  const fix = (u: string) => u.replace(/^(\s*)(?:http:)?\/\//i, '$1https://');
  return html
    .replace(IMG_TAG, (tag) => tag
      .replace(/(\bsrc\s*=\s*)(["'])([^"']*)\2/i, (_a, pre: string, q: string, u: string) => `${pre}${q}${fix(u)}${q}`)
      .replace(/(\bsrcset\s*=\s*)(["'])([^"']*)\2/i, (_a, pre: string, q: string, u: string) => `${pre}${q}${u.split(',').map((c) => fix(c)).join(',')}${q}`))
    .replace(/(\bbackground\s*=\s*)(["'])([^"']*)\2/gi, (_a, pre: string, q: string, u: string) => `${pre}${q}${fix(u)}${q}`)
    .replace(/url\(\s*(["']?)\s*(?:http:)?\/\//gi, 'url($1https://');
}

export function stripDangerous(html: string): string {
  return html
    // an unfinished script would run to the end of the page, so it is removed to the end of the page (one pass, however many there are)
    .replace(/<script\b[\s\S]*?(?:<\/script\s*>|$)/gi, '')
    .replace(/<(?:iframe|object|embed|applet|form|base|link)\b[^>]{0,1500}>/gi, '')
    .replace(/<meta\b[^>]{0,2000}>/gi, (tag) => (/http-equiv\s*=\s*["']?(?:refresh|content-security-policy)/i.test(tag) ? '' : tag))
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|xlink:href)\s*=\s*(["']?)\s*javascript:[^"'>\s]*\2/gi, '$1="#"')
    // A page opened from a link must not be able to reach back into this one.
    .replace(/<a\b/gi, '<a rel="noopener noreferrer"');
}

/**
 * What type an attachment is opened with. A blob URL belongs to THIS app's origin, so an HTML or SVG attachment opened that way
 * would run its scripts as Post. Only types that cannot run code keep their type (so they preview); everything else is forced to a
 * download-style type.
 */
export function safeBlobType(contentType: string, name: string): string {
  if (runsCode(contentType, name)) return 'application/octet-stream';
  const t = contentType.toLowerCase().split(';')[0].trim();
  if (t === 'application/pdf' || /^image\/(png|jpe?g|gif|webp|heic|heif|avif|bmp)$/.test(t) || t === 'text/plain') return t;
  return 'application/octet-stream';
}

/** True for what can run code when it is opened from this site's own address: web pages, vector pictures, scripts. */
function runsCode(contentType: string, name: string): boolean {
  const t = contentType.toLowerCase().split(';')[0].trim();
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  return /^(text\/html|application\/xhtml|image\/svg|text\/xml|application\/xml|application\/javascript|text\/javascript|application\/x-)/.test(t) || ['html', 'htm', 'xhtml', 'svg', 'xml', 'js', 'mjs', 'hta'].includes(ext);
}

/**
 * The type a file is handed over with when it leaves Post for another app (the share sheet). Its real type, so a phone offers the right apps
 * (Word for a .docx), unless it could run code here, which is then handed over as plain data. Nothing opened from Post's own address uses this.
 */
export function shareType(contentType: string, name: string): string {
  if (runsCode(contentType, name)) return 'application/octet-stream';
  const t = contentType.toLowerCase().split(';')[0].trim();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(t) ? t : 'application/octet-stream';
}

/** A transparent 1×1 picture. Stands in for a `cid:` picture that is not known (yet), so the frame never tries to load an address it cannot open. */
export const BLANK_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** A picture's id as the mail writes it (`cid:Logo%40x.com`) and as Outlook lists it (`<logo@x.com>`) both become the same plain lowercase word. */
export function cidKey(id: string): string {
  let k = String(id ?? '').trim().replace(/^<|>$/g, '');
  if (k.includes('%')) { try { k = decodeURIComponent(k); } catch { /* not encoded after all: kept as written */ } }
  return k.toLowerCase();
}

const CID_REF = /cid:([^"'\s)>]+)/gi;

/** Every picture the text points at with `cid:`, as plain ids. */
export function cidRefs(html: string): Set<string> {
  const out = new Set<string>();
  for (const m of html.matchAll(CID_REF)) out.add(cidKey(m[1]));
  return out;
}

/**
 * Replaces `cid:` picture references with the inline attachment data (already fetched), so pictures embedded in the mail show. A reference
 * that is not known is left alone, or, when `missing` is given, swapped for that wherever a picture is expected (never in the visible text).
 */
export function inlineCids(html: string, cids: Record<string, string>, missing?: string): string {
  const known = html.replace(CID_REF, (all, id: string) => cids[cidKey(id)] ?? all);
  return missing === undefined ? known : known.replace(/((?:src|background|poster)\s*=\s*["']?|url\(\s*["']?)cid:[^"'\s)>]+/gi, (_all, before: string) => `${before}${missing}`);
}

// ---- quoted history in replies -------------------------------------------------------------------------------------------------------

/** The little button that opens what a reply quotes. A <details> element works with no script, so it also works in the frame that runs none. */
const QUOTE_OPEN = '<details class="pq"><summary></summary>';

/** In a plain-text reply, runs of lines that start with ">" (the earlier message) fold away. The line that introduces them ("On ... wrote:") stays. Input is already escaped. */
function foldQuotedLines(escaped: string): string {
  const lines = escaped.split('\n');
  const out: string[] = [];
  let run: string[] = [];
  const quoted = (l: string) => /^\s*&gt;/.test(l);
  const flush = () => {
    if (run.length >= 2 && out.some((l) => l.trim())) out.push(`${QUOTE_OPEN}${run.join('\n')}</details>`);
    else out.push(...run);
    run = [];
  };
  for (const l of lines) { if (quoted(l)) run.push(l); else { if (run.length) flush(); out.push(l); } }
  if (run.length) flush();
  return out.join('\n');
}

const BLOCKQUOTE = /<(\/?)blockquote\b[^>]{0,500}>/gi;
// Where the earlier messages begin in what Outlook writes: its "From: ... Sent: ..." block (web and desktop), and the marker Outlook for iOS and Android adds.
const OUTLOOK_START = [
  /(?:<hr\b[^>]{0,300}>\s*)?<div\b[^>]{0,200}\bid=["']?divRplyFwdMsg["']?[^>]{0,300}>/i,
  /<div\b[^>]{0,200}\bid=["']?appendonsend["']?[^>]{0,200}>\s*<\/div>\s*(?:<hr\b[^>]{0,300}>\s*)?<div\b[^>]{0,200}\bid=["']?divRplyFwdMsg/i,
  /<div\b[^>]{0,200}border-top:\s*solid[^>]{0,300}>\s*<p\b[^>]{0,300}>\s*<b\b[^>]{0,100}>(?:<span\b[^>]{0,300}>)?\s*(?:From|Fra|Von|De|Från):/i,
];

/**
 * Folds away the earlier messages a reply quotes (a blockquote, Outlook's "From: ... Sent: ..." block and everything after it), each behind a small
 * button, so a long conversation is read from the newest words down. Only when there is something outside the folded part to read: a message that
 * is nothing but quotation is left as it is, and so is anything this does not recognise. Meant for replies; a forward's content is the message.
 */
export function collapseQuoted(html: string): string {
  let out = html;
  // Outlook: from the start of the quoted block to the end of the message.
  let cut = -1;
  for (const re of OUTLOOK_START) { const m = re.exec(out); if (m && (cut < 0 || m.index < cut)) cut = m.index; }
  if (cut > 0 && visibleText(out.slice(0, cut)).length >= 2) out = `${out.slice(0, cut)}${QUOTE_OPEN}${out.slice(cut)}</details>`;
  else {
    // Everyone else: the blockquotes at the top level (a blockquote inside one is part of it).
    let depth = 0, from = -1;
    const parts: [number, number][] = [];
    for (const m of out.matchAll(BLOCKQUOTE)) {
      if (!m[1]) { if (depth++ === 0) from = m.index; }
      else if (depth > 0 && --depth === 0 && from >= 0) { parts.push([from, m.index + m[0].length]); from = -1; }
    }
    if (parts.length) {
      let rest = '';
      let at = 0;
      for (const [a, b] of parts) { rest += out.slice(at, a); at = b; }
      rest += out.slice(at);
      if (visibleText(rest).length >= 2) {
        let res = '', pos = 0;
        for (const [a, b] of parts) { res += `${out.slice(pos, a)}${QUOTE_OPEN}${out.slice(a, b)}</details>`; pos = b; }
        out = res + out.slice(pos);
      }
    }
  }
  return out;
}

export interface FrameOptions {
  remoteImages: boolean;
  /** Fold away the earlier messages a reply quotes. */
  collapseQuotes?: boolean;
  /** The colours of a dark page, for a message whose own colours have been made to fit it (see darkmail.ts). Left out: the white page mail is written for. */
  ground?: Ground;
  /** How much bigger or smaller than it was written the text is shown (1: as written). */
  scale?: number;
}

const PAPER: Ground = { bg: '#fff', ink: '#1E2430', mu: '#5B6472', line: '#D5D9E0', chip: '#E9ECF1', link: '#1F5FBF' };

/**
 * The full document for the iframe's srcdoc. Links open in a new tab; nothing can run. The message sits in two boxes (`#pw`, `#pwi`) so the
 * page around it can shrink a design that is wider than the screen to fit, instead of cutting it off.
 */
export function frameDocument(bodyHtml: string, o: FrameOptions): string {
  const img = o.remoteImages ? "img-src data: https: http:;" : 'img-src data:;';
  const csp = `default-src 'none'; ${img} style-src 'unsafe-inline'; font-src data:;`;
  const g = o.ground ?? PAPER, k = o.scale ?? 1;
  // On paper a dark page would print as light text on white, so it is printed the way it was before: black.
  const print = o.ground ? '@media print{html{color-scheme:light}body,body *{color:#000!important;background:transparent!important}}' : '';
  // A picture never grows past the page. Its height is left to the sender here, because a spacer picture stretched to a size must stay that
  // size; the page corrects pictures that were squeezed (see `unsqueeze` in Reader).
  const css = `html{color-scheme:${o.ground ? 'dark' : 'light'}}body{margin:0;padding:14px 16px;font:${grown(15, k)}px/1.5 -apple-system,system-ui,'DM Sans',sans-serif;color:${g.ink};background:${g.bg};word-wrap:break-word;overflow-wrap:anywhere}html{overflow:hidden}#pw{overflow:hidden}#pwi{transform-origin:0 0}img{max-width:100%}table{max-width:100%}td img,a img{vertical-align:top}a{color:${g.link}}blockquote{margin:8px 0;padding-left:12px;border-left:3px solid ${g.line};color:${g.mu}}pre{white-space:pre-wrap}details.pq>summary{list-style:none;display:inline-block;cursor:pointer;margin:6px 0;padding:1px 12px;border-radius:12px;background:${g.chip};color:${g.mu};font:600 13px/1.6 -apple-system,system-ui,sans-serif}details.pq>summary::-webkit-details-marker{display:none}details.pq>summary::before{content:'Show quoted text'}details.pq[open]>summary::before{content:'Hide quoted text'}details.pq[open]>summary{margin-bottom:8px}${fontTagRules(k)}${o.remoteImages ? '' : 'img:not([src^="data:"]){visibility:hidden;max-height:48px!important}'}${print}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>${css}</style></head><body><div id="pw"><div id="pwi">${stripDangerous(fixPictureUrls(scaleText(o.collapseQuotes ? collapseQuoted(bodyHtml) : bodyHtml, k)))}</div></div></body></html>`;
}

// ---- messages that are only pictures --------------------------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = Object.assign(Object.create(null), {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", zwnj: '', zwj: '', shy: '',
  aelig: 'æ', oslash: 'ø', aring: 'å', AElig: 'Æ', Oslash: 'Ø', Aring: 'Å', eacute: 'é', egrave: 'è', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', euro: '€', copy: '©', reg: '®', trade: '™', deg: '°', times: '×', rarr: '→',
});

/** Without what nobody sees: comments, styles, scripts, and the grey preview line many newsletters start with (text that is hidden on purpose). */
const seen = (html: string) => html
  .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
  .replace(/<(style|script|head|title)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
  .replace(/<([a-z][a-z0-9]*)\b[^>]{0,600}?(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px)?\s*[;"'])[^>]{0,600}>[\s\S]{0,2000}?<\/\1\s*>/gi, ' ');

const decode = (s: string) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (_a, e: string) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n === 160 || n === 8203 || n === 847 ? ' ' : n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? ' ';
});

/**
 * A text without its tags: exactly what `s.replace(/<[^>]{0,2000}>/g, by)` gives, but the end of a tag is looked for once. The pattern looks 2000 characters
 * ahead from every "<", which is a second of work on a message made of thousands of tags that never end.
 */
export function withoutTags(s: string, by: string): string {
  let out = '', from = 0, end = -1;
  for (let at = s.indexOf('<'); at >= 0; at = s.indexOf('<', at + 1)) {
    if (end < at) end = s.indexOf('>', at);
    if (end < 0) break;
    if (end - at > 2001) continue; // too long for a tag
    out += s.slice(from, at) + by;
    from = end + 1; at = end;
  }
  return out + s.slice(from);
}

/** The words a person would read in a message: tags, styles, scripts and the hidden "preview" text gone, spaces squeezed. Bounded work for any input. */
export function visibleText(html: string): string {
  return decode(withoutTags(seen(html), ' ')).replace(/[\s\u00a0\u200b-\u200f\u2060\u034f\ufeff]+/g, ' ').trim();
}

/**
 * The words of a message with their lines and paragraphs, for a place where the message itself is not drawn (a card in Triage). `fresh`: only what is
 * new in a reply, without the earlier messages it quotes; a message that is nothing but quotation is given whole. Only the start of a huge message is read.
 */
export function readText(body: { contentType: 'html' | 'text'; content: string }, fresh = false): string {
  let t = body.content.slice(0, 300_000);
  let cut = false;
  if (body.contentType === 'text') {
    t = t.replace(/\r\n?/g, '\n');
    if (fresh) {
      const own = t.replace(/\n[ \t]*(?:_{20,}|-{3,}[^\n]{4,60}-{3,})[ \t]*\n[\s\S]*$/, '\n').split('\n').filter((l) => !/^\s*>/.test(l)).join('\n');
      if (own.trim() && own.length < t.length) { t = own; cut = true; }
    }
  } else {
    if (fresh) { const own = collapseQuoted(t).replace(/<details class="pq">[\s\S]*?<\/details>/g, '<br>'); cut = own.length < t.length; t = own; }
    const word = /\bMsoNormal\b/.test(t); // Word writes every line as a paragraph of its own, with no space between them
    t = decode(withoutTags(seen(t).replace(/\s+/g, ' ')
      .replace(/<br\b[^>]{0,200}>|<\/(?:div|li|tr|ul|ol|table|blockquote)\s*>/gi, '\n').replace(/<\/(p|h[1-6])\s*>/gi, (_a, tag: string) => (word && /^p$/i.test(tag) ? '\n' : '\n\n'))
      .replace(/<li\b[^>]{0,2000}>/gi, '• ').replace(/<\/t[dh]\s*>/gi, ' '), ''));
  }
  t = t.replace(/[^\S\n]+|[\u200b-\u200f\u2060\u034f\ufeff]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // What introduced the quotation ("On Monday, Ola wrote:") has nothing to introduce any more.
  return cut ? t.replace(/(?:^|\n)[^\n]{0,200}\b(?:skrev|wrote|schrieb)\b[^\n]{0,160}:$/i, '').trim() || t : t;
}

/** How many real pictures a message has: tracking pixels (1 or 2 pixels wide or high) and empty pictures do not count, a table background does. */
export function countPictures(html: string): number {
  let n = 0;
  for (const tag of html.match(IMG_TAG) ?? []) {
    if (!/\bsrc\s*=\s*["']?\s*[^"'\s>]/i.test(tag)) continue;
    if (!isTinyPicture(tag)) n++;
  }
  return n + (html.match(/\bbackground\s*=\s*["']?[^"'\s>]{4}/gi)?.length ?? 0) + (html.match(/background(?:-image)?\s*:[^;"'>]{0,80}url\(/gi)?.length ?? 0);
}

/** True for a message that is, in practice, one or more pictures: nothing to read apart from a line or two ("View in browser", an address). */
export function isPictureMail(html: string): boolean {
  // Only the start is looked at: a message with that much in it is not "only a picture", and a hostile one costs no more than a normal one.
  const head = html.length > 300_000 ? html.slice(0, 300_000) : html;
  return countPictures(head) > 0 && visibleText(head).length <= 140;
}
