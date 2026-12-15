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

/** The frame is made as narrow as the screen, and a design that is wider is shrunk to fit it, so nothing is cut off on the right. */
export const MIN_FIT = 0.3;

/**
 * Sizes the page inside the frame. `pw` is a box as wide as the frame, `pwi` the message itself. When the message needs more room than there
 * is (a table with a fixed width, a wide line) it is laid out at the width it asks for and then scaled down to fit, like a phone browser does.
 * Returns the height the frame needs.
 */
export function fitPage(d: Document): number {
  const pw = d.getElementById('pw') as HTMLElement | null;
  const pwi = d.getElementById('pwi') as HTMLElement | null;
  const body = d.body;
  if (!pw || !pwi || !body) return Math.max(80, d.documentElement.scrollHeight);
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
  return Math.max(80, d.documentElement.scrollHeight, body.scrollHeight);
}
