import { useEffect, useMemo, useRef } from 'react';
import type { State } from '../core/controller.ts';
import type { Ground } from '../core/darkmail.ts';
import { frameDocument, hasRemoteImages, isPictureMail, textToHtml, visibleText } from '../core/html.ts';
import { cleanLinks, linkWarning, type LinkWarning } from '../core/links.ts';
import { parseMailto } from '../core/mailto.ts';
import { themeVars } from '../core/settings.ts';
import { withoutTrackers } from '../core/trackers.ts';
import type { MailBody } from '../core/types.ts';
import { Icon, Sheet } from './ui.tsx';
import { copyText } from './clipboard.ts';
import { go, useC, useDark } from './ctx.tsx';
import { plates } from './darkmail.ts';
import { fitPage } from './pictures.ts';

// A message as it is shown, wherever that is: where it is read, and under an answer to it.

/** Pictures inside a message, remembered while Post is open so going back and forth between messages does not fetch them again. */
export const picturesSeen = new Map<string, { pics: { cids: Record<string, string>; from: Record<string, string>; failed: number }; embedded: string[] }>();

/** A message made ready to be shown: without its trackers (they never load, whatever is decided about pictures) and with the codes taken out of its links. */
export function readied(body: MailBody, o: { foldQuotes: boolean; cleanLinks: boolean }) {
  const isHtml = body.contentType === 'html';
  const t = isHtml ? withoutTrackers(body.content) : { html: textToHtml(body.content, { collapseQuotes: o.foldQuotes }), count: 0, who: [] as string[] };
  const l = o.cleanLinks ? cleanLinks(t.html) : { html: t.html, links: 0 };
  return {
    html: l.html, links: l.links, trackers: { count: t.count, who: t.who },
    remote: isHtml && hasRemoteImages(t.html),
    // A message that is only pictures (a newsletter made of one image, a photo sent without a word) is looked at differently: the pictures are the message.
    onlyPictures: isHtml && isPictureMail(t.html),
    // With little to read, pictures attached to the message are shown right in it, so a mail that says "here are the photos" shows them.
    short: (isHtml ? visibleText(t.html).length : body.content.trim().length) <= 500,
  };
}

/** The colours of the dark page a plain message is written on in dark mode; nothing when the app is light. */
export function useGround(s: State): Ground | undefined {
  const dark = useDark(s.settings.theme);
  return useMemo(() => {
    if (!dark) return undefined;
    const v = themeVars(s.settings, true);
    return { bg: v['--card'], ink: v['--ink'], mu: v['--mu'], line: v['--ln'], chip: v['--ln'], link: '#8AB4F8' };
  }, [dark, s.settings.look, s.settings.pureBlack]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The message itself. `ground`: the colours of the dark page, for a message that has been made to fit it; without it the page is white, as mail expects. */
export function Frame({ html, remote, ground, scale, quotes, warn, from, onPicture, onMailto, onLink }: { html: string; remote: boolean; ground?: Ground; scale: number; quotes: boolean; warn?: boolean; from?: string; onPicture?: (src: string, alt: string) => void; onMailto?: (href: string) => void; onLink?: (href: string, w: LinkWarning) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const doc = useMemo(() => frameDocument(html, { remoteImages: remote, ground, scale, collapseQuotes: quotes }), [html, remote, ground, scale, quotes]);
  const pictureRef = useRef(onPicture);
  pictureRef.current = onPicture;
  const mailtoRef = useRef(onMailto);
  mailtoRef.current = onMailto;
  const linkRef = useRef(onLink);
  linkRef.current = onLink;
  const warnRef = useRef(warn);
  warnRef.current = warn;
  // The frame is as tall as the mail. Pictures arrive after the page loads, so the height is re-measured whenever anything changes size
  // or a picture finishes (or fails); a picture that fails is tried once more before being left alone. A design wider than the screen is
  // shrunk to fit (fitPage) instead of being cut off at the right edge.
  const fit = () => { const d = ref.current?.contentDocument; if (d && ref.current) { if (ground) plates(d); const h = fitPage(d); if (ref.current.style.height !== `${h}px`) ref.current.style.height = `${h}px`; } };
  const watch = () => {
    const f = ref.current; const d = f?.contentDocument; const w = f?.contentWindow;
    if (!f || !d || !w) return;
    fit();
    const RO = (w as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (RO && d.body) new RO(fit).observe(d.body);
    d.addEventListener('load', fit, true);
    d.addEventListener('error', (e) => {
      const img = e.target as HTMLImageElement;
      if (img?.tagName === 'IMG' && !img.dataset.retried && img.src.startsWith('https:')) { img.dataset.retried = '1'; const src = img.src; setTimeout(() => { img.src = ''; img.src = src; }, 1500); }
      fit();
    }, true);
    // A picture that is not a link opens full size, to look at, zoom and save. One that is a link keeps doing what the link says.
    d.addEventListener('click', (e) => {
      // A link to an address writes a message here, in Post, instead of handing it to whatever mail app the phone has.
      const link = (e.target as Element | null)?.closest?.('a');
      const href = link?.getAttribute('href') ?? '';
      if (link && /^mailto:/i.test(href) && mailtoRef.current) { e.preventDefault(); mailtoRef.current(href); return; }
      // A link that is not going where it says is stopped with a question first.
      if (link && warnRef.current && linkRef.current && /^https?:/i.test(href)) {
        const w = linkWarning(href, link.textContent ?? '', { from });
        if (w) { e.preventDefault(); linkRef.current(href, w); return; }
      }
      const img = e.target as HTMLElement | null;
      if (!img || img.tagName !== 'IMG' || img.closest('a')) return;
      const el = img as HTMLImageElement;
      if (el.clientWidth < 80 || el.clientHeight < 60 || !el.currentSrc) return;
      pictureRef.current?.(el.currentSrc, el.alt);
    });
  };
  useEffect(() => { const t = setTimeout(fit, 150); return () => clearTimeout(t); }, [doc]);
  return <iframe ref={ref} className={`frame${ground ? ' night' : ''}`} title="Message" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={doc} scrolling="no" onLoad={watch} />;
}

/** A link to an address in a message: a new message to it, here in Post, with whatever the link says it should hold. */
export const openMailto = (href: string) => {
  const r = parseMailto(href);
  if (r) go({ name: 'compose', mode: 'new', to: r.to.join(', '), ...(r.cc.length ? { cc: r.cc.join(', ') } : {}), ...(r.subject ? { subject: r.subject } : {}), ...(r.body ? { body: r.body } : {}) });
};

/** A link that is not going where it says: whether to open it is asked first. */
export function LinkSheet({ ask, onClose }: { ask: { href: string; w: LinkWarning }; onClose: () => void }) {
  const c = useC();
  return (
    <Sheet title="Check this link" onClose={onClose}>
      <div className="card"><div className="it"><span className="ico warnico"><Icon n="warn" /></span><span className="rw">{ask.w.message}<small className="linkto">{ask.href.length > 140 ? `${ask.href.slice(0, 140)}…` : ask.href}</small></span></div></div>
      <div className="btns" style={{ marginTop: 14 }}>
        <button className="p" onClick={onClose}>Do not open</button>
        <button className="q" onClick={() => { onClose(); window.open(ask.href, '_blank', 'noopener,noreferrer'); }}>Open anyway</button>
      </div>
      <button className="alt" style={{ margin: '10px 16px 0', width: 'calc(100% - 32px)' }} onClick={() => { void copyText(ask.href).then((ok) => c.toast(ok ? 'Link copied' : 'Could not copy')); onClose(); }}>Copy the link</button>
    </Sheet>
  );
}
