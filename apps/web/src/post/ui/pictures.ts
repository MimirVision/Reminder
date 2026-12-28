// Pictures inside a message: making a big photo light enough to sit in the text, and correcting pictures a design has squeezed.

/**
 * Draws a picture smaller (longest side `maxSide`) and gives it back as a JPEG, or null when the phone cannot read it (a type its browser does
 * not know) or the result would not be smaller. Photos are 3 to 12 MB; on a screen 2000 pixels is more than enough, and the whole message has
 * to travel inside one page, so this keeps a mail with three photos from being 30 MB of text.
 */
export async function shrinkPicture(bytes: Uint8Array, type: string, maxSide = 2000): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (typeof document === 'undefined') return null;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  try {
    // An <img> is read the way the phone shows photos, so one taken sideways is turned the right way up.
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return null;
    const k = Math.min(1, maxSide / Math.max(w, h));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    const g = cv.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); // a transparent picture is drawn on the white page it was made for
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.86));
    cv.width = 0; cv.height = 0;
    if (!blob || blob.size >= bytes.byteLength) return k < 1 && blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/jpeg' } : null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Pictures that a design has squeezed: Outlook writes `width` and `height` (and a height in the style) for a picture, and when the screen is
 * narrower than that the width is cut down but the height stays, so the picture is stretched tall. A real picture (not a spacer or a pixel)
 * shown clearly out of shape gets its height from its width again. Pictures cut to a shape on purpose (`object-fit`) and small icons are left alone.
 */
export function unsqueeze(d: Document): void {
  const view = d.defaultView;
  if (!view) return;
  for (const img of Array.from(d.images)) {
    if (!img.complete || img.naturalWidth <= 16 || img.naturalHeight <= 16) continue;
    const w = img.clientWidth, h = img.clientHeight;
    if (w < 120 || h < 1) continue;
    const natural = img.naturalWidth / img.naturalHeight;
    if (Math.abs(w / h - natural) / natural < 0.04) continue;
    if (view.getComputedStyle(img).objectFit !== 'fill') continue;
    img.style.setProperty('height', 'auto', 'important');
  }
}

const BLANK = /^[\s\u200b-\u200f\u2060\ufeff]*$/; // \s has the no-break space too
const PLAIN = /^(?:P|DIV|SPAN|FONT|B|I|U|EM|STRONG|SMALL|BIG|O:P|CENTER|SECTION|ARTICLE|MAIN|H[1-6])$/;
const SOLID = 'img,table,hr,video,audio,svg,canvas,input,button,iframe,object,details';
/** What a reader does not see at all: comments, spaces, styles, a hidden preview line. */
function unseen(n: Node, view: Window): boolean {
  if (n.nodeType === 3) return BLANK.test(n.nodeValue ?? '');
  if (n.nodeType !== 1) return true;
  return /^(?:STYLE|SCRIPT|TITLE|META|LINK|BASE|HEAD)$/.test((n as Element).tagName) || view.getComputedStyle(n as Element).display === 'none';
}
/** An empty line: a line break, or a plain block with nothing in it but spaces. A block with a colour or a line of its own is part of the design. */
function hollow(e: HTMLElement, view: Window): boolean {
  if (e.tagName === 'BR') return true;
  if (!PLAIN.test(e.tagName) || !BLANK.test(e.textContent ?? '') || e.querySelector(SOLID)) return false;
  const c = view.getComputedStyle(e);
  return c.backgroundImage === 'none' && /^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor) && !parseFloat(c.borderTopWidth) && !parseFloat(c.borderBottomWidth);
}

/**
 * The room above the first word and under the last is the app's own, the same for every message. A mail that starts with a paragraph (which brings
 * a margin) or ends with a row of empty lines would otherwise float in its card. Only empty lines and the outer margins at the two ends go; it
 * stops at the first word, picture or table, so a design keeps the air it was given.
 */
export function trimEnds(d: Document): void {
  const view = d.defaultView, root = d.getElementById('pwi');
  if (!view || !root) return;
  for (const end of ['top', 'bottom'] as const) {
    let box: HTMLElement = root;
    for (let i = 0; i < 400; i++) {
      let n: Node | null = end === 'top' ? box.firstChild : box.lastChild;
      while (n && unseen(n, view)) {
        if (n.nodeType === 3 && n.nodeValue!.includes('\u00a0')) n.nodeValue = ''; // a line that holds only a no-break space
        n = end === 'top' ? n.nextSibling : n.previousSibling;
      }
      if (!n || n.nodeType !== 1) break;
      const e = n as HTMLElement;
      if (hollow(e, view)) { e.style.setProperty('display', 'none', 'important'); continue; }
      if (!PLAIN.test(e.tagName) && !/^(?:UL|OL|DL|BLOCKQUOTE|PRE|TABLE)$/.test(e.tagName)) break;
      e.style.setProperty(`margin-${end}`, '0', 'important');
      if (!PLAIN.test(e.tagName)) break;
      box = e;
    }
  }
}

/** The frame is made as narrow as the screen, and a design that is wider is shrunk to fit it, so nothing is cut off on the right. */
export const MIN_FIT = 0.3;
/** One line of text and the room around it. */
const MIN_HEIGHT = 50;

/**
 * Sizes the page inside the frame. `pw` is a box as wide as the frame, `pwi` the message itself. When the message needs more room than there
 * is (a table with a fixed width, a wide line) it is laid out at the width it asks for and then scaled down to fit, like a phone browser does.
 * Returns the height the frame needs.
 */
export function fitPage(d: Document): number {
  const pw = d.getElementById('pw') as HTMLElement | null;
  const pwi = d.getElementById('pwi') as HTMLElement | null;
  const body = d.body;
  if (!pw || !pwi || !body) return Math.max(MIN_HEIGHT, d.documentElement.scrollHeight);
  // Start from the natural size, so a frame that gets wider (turning the phone, opening a pane) does not keep an old scale.
  pwi.style.width = ''; pwi.style.transform = ''; pw.style.height = '';
  unsqueeze(d);
  const room = pw.clientWidth;
  const need = Math.max(pwi.scrollWidth, pwi.offsetWidth);
  // A design only a little too wide is not worth shrinking; one that is many times too wide is a hidden element, not the design.
  if (room > 0 && need > room + 3 && need <= room * 3.4) {
    const k = Math.max(MIN_FIT, room / need);
    pwi.style.width = `${need}px`;
    pwi.style.transform = `scale(${k})`;
    unsqueeze(d);
    pw.style.height = `${Math.ceil(pwi.offsetHeight * k)}px`;
  }
  return Math.max(MIN_HEIGHT, d.documentElement.scrollHeight, body.scrollHeight);
}
