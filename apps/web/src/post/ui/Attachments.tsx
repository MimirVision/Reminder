import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Opened } from '../core/controller.ts';
import { extOf, fileKind, kindHue, kindWord, mimeOf, saveName, tileLabel, viewable } from '../core/files.ts';
import { fileSize } from '../core/format.ts';
import { safeBlobType, shareType } from '../core/html.ts';
import type { AttachmentRef, Mail } from '../core/types.ts';
import { zipList, zipLocked, zipRead, ZipError, type ZipEntry } from '../core/zip.ts';
import { describeWhen, parseIcs, parseVcf } from '../core/cards.ts';
import { useC } from './ctx.tsx';
import { openPdf, PdfLocked, type PdfDoc } from './pdf.ts';
import { Icon, overlay, useDialog } from './ui.tsx';

// What is attached to a message: a list of files, and a viewer that shows a PDF, a picture, a text file or what is inside a zip, in Post, and
// lets you save or share any file (on an iPhone: Save to Files, or open it in another app). A file locked with a password (a PDF, a zip) asks
// for the password right in the viewer.

const SHOW_FIRST = 4;
const PHOTOS = 6;
const PHOTO_MAX = 10_000_000;

/** The tile in front of a file: its ending (PDF, DOCX) in the colour of its kind. */
export function FileTile({ name, type, kind, big = false }: { name: string; type?: string; kind?: 'file' | 'item' | 'link'; big?: boolean }) {
  const hue = kindHue(kind === 'item' ? 'mail' : kind === 'link' ? 'other' : fileKind(name, type));
  return <span className={`fi${big ? ' big' : ''}${hue === undefined ? ' plain' : ''}`} style={hue === undefined ? undefined : { '--h': hue } as CSSProperties} aria-hidden="true">{tileLabel(name, kind)}</span>;
}

/** One row per file. Tapping a row opens the viewer (the message holds it, so a picture in the text and a file in the list open the same one). */
export function FileList({ m, files, failed, onOpen, onRetry }: { m: Mail; files: AttachmentRef[]; failed: boolean; onOpen: (a: AttachmentRef) => void; onRetry: () => void }) {
  const [all, setAll] = useState(false);
  void m;
  if (!files.length && !failed) return null;
  const shown = all ? files : files.slice(0, SHOW_FIRST);
  return (
    <div className="files" role="group" aria-label="Attachments">
      {shown.map((a) => (
        <button key={a.id} className="file" onClick={() => onOpen(a)} aria-label={`Open ${a.name}`}>
          <FileTile name={a.name} type={a.contentType} kind={a.kind} />
          <span className="fn"><b>{a.name}</b><span><span className="kw">{kindWord(fileKind(a.name, a.contentType))}{a.size ? ' · ' : ''}</span>{a.size ? fileSize(a.size) : ''}</span></span>
          <Icon n="chev" size={18} className="fc" />
        </button>
      ))}
      {files.length > SHOW_FIRST && !all && <button className="file more-files" onClick={() => setAll(true)}>Show all {files.length} files</button>}
      {failed && <div className="file warn-row"><span>The list of files could not be loaded.</span><button onClick={onRetry}>Try again</button></div>}
    </div>
  );
}

/** For a message with next to no text: the pictures attached to it, shown right under the text, so "here are the photos" shows them. */
export function PhotoStrip({ m, files, onOpen }: { m: Mail; files: AttachmentRef[]; onOpen: (a: AttachmentRef) => void }) {
  const photos = files.filter((a) => (a.kind ?? 'file') === 'file' && viewable(a.name, a.contentType) === 'image' && a.size <= PHOTO_MAX).slice(0, PHOTOS);
  if (!photos.length) return null;
  return <div className={`photos n${Math.min(photos.length, 3)}`}>{photos.map((a) => <Photo key={a.id} m={m} a={a} onOpen={() => onOpen(a)} />)}</div>;
}

/** A picture attached to the message, shown in it. It is fetched when it comes near the screen, not before. */
function Photo({ m, a, onOpen }: { m: Mail; a: AttachmentRef; onOpen: () => void }) {
  const c = useC();
  const box = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  const [url, setUrl] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let live = true, made: string | null = null;
    c.openAttachment(m, a).then((f) => {
      if (!live || f.link || !f.bytes.byteLength) { if (live) setBad(true); return; }
      made = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: safeBlobType(mimeOf(f.name, f.type), f.name) }));
      setUrl(made);
    }).catch(() => { if (live) setBad(true); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [near, c, m, a]);
  if (bad) return null; // a picture that cannot be shown here is still in the list below, to save or open elsewhere
  return (
    <button ref={box} type="button" className={`photo${url ? ' ready' : ''}`} onClick={onOpen} aria-label={`Open ${a.name}`}>
      {url ? <img src={url} alt={a.name} onError={() => setBad(true)} /> : <span className="spin" aria-hidden="true" />}
    </button>
  );
}

// ---- passwords --------------------------------------------------------------------------------------------------------------------------

// A password someone typed is kept until Post is closed (never saved on the phone, never sent anywhere), so opening the same file again, or
// the next payslip from the same sender, does not ask again.
const passwords = new Map<string, string>();
const recall = (keys: string[]) => { for (const k of keys) { const p = passwords.get(k); if (p) return p; } return undefined; };
const remember = (pw: string, keys: string[]) => { for (const k of keys) { passwords.delete(k); passwords.set(k, pw); } while (passwords.size > 60) passwords.delete(passwords.keys().next().value!); };
/** What a password is remembered under: this very file, and everything from the same sender. */
const passKeys = (m: Mail, a: { id: string }) => [`file:${m.key}|${a.id}`, `from:${m.fromAddress.toLowerCase()}`];

/** The question a locked file asks: its password. The wrong one is said plainly and stays in the box, selected, so a typo is one edit away. */
function LockForm({ name, wrong, busy, onSubmit, more }: { name: string; wrong: boolean; busy: boolean; onSubmit: (pw: string) => void; more?: ReactNode }) {
  const [v, setV] = useState('');
  const [show, setShow] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (wrong) { input.current?.focus(); input.current?.select(); } }, [wrong]);
  return (
    <form className="vlock" onSubmit={(e) => { e.preventDefault(); if (v && !busy) onSubmit(v); }}>
      <span className="fi big"><Icon n="lock" size={30} /></span>
      <b>{name}</b>
      <span>This file is locked with a password. Type it to open the file here.</span>
      <div className={`pwbox${wrong ? ' bad' : ''}`}>
        <input ref={input} type={show ? 'text' : 'password'} value={v} onChange={(e) => setV(e.target.value)} placeholder="Password" aria-label="Password" aria-invalid={wrong} aria-describedby={wrong ? 'lock-err' : undefined}
          autoFocus autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
      </div>
      {wrong && <span id="lock-err" className="lockerr" role="alert">That password is not right. Check it and try again.</span>}
      <div className="vbtns">
        <button className="cta" type="submit" disabled={!v || busy}>{busy ? 'Opening…' : 'Open'}</button>
        {more}
      </div>
      <small>Post keeps the password only until you close the app. It is never sent anywhere.</small>
    </form>
  );
}

// ---- the viewer ---------------------------------------------------------------------------------------------------------------------------

type Load = { phase: 'loading' } | { phase: 'error'; message: string; id: string } | { phase: 'ready'; file: Opened; id: string };

const asFile = (f: Opened) => new File([f.bytes as BlobPart], f.name, { type: shareType(f.type, f.name) });
const canShare = (f: Opened) => { try { return typeof navigator.canShare === 'function' && navigator.canShare({ files: [asFile(f)] }); } catch { return false; } };

/** The way to put a file on a phone: the share sheet has Save to Files and every app that can open it. Called straight from a tap. */
async function shareFile(f: Opened): Promise<'shared' | 'cancelled' | 'failed'> {
  try { await navigator.share({ files: [asFile(f)], title: f.name }); return 'shared'; } catch (e) { return (e as { name?: string })?.name === 'AbortError' ? 'cancelled' : 'failed'; }
}

function downloadFile(f: Opened) {
  const url = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url; a.download = f.name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const ZOOMS = [1, 1.5, 2, 3];

// Viewers can sit on top of each other (a picture inside a zip inside a message); the keyboard belongs to the top one.
const stack: symbol[] = [];

interface ShellProps {
  title: string; sub: string; onClose: () => void; closeLabel?: string; back?: boolean;
  actions?: ReactNode; zoomable?: boolean; zoom: number; setZoom: (f: (z: number) => number) => void;
  nav?: { index: number; count: number; go: (d: number) => void };
  children: ReactNode;
}

/** The frame of the viewer: the header (close, name, save, share, next and previous file), the body and the zoom buttons. */
function Shell({ title, sub, onClose, closeLabel = 'Close', back, actions, zoomable, zoom, setZoom, nav, children }: ShellProps) {
  const host = overlay();
  const keys = useRef({ onClose, nav, zoomable, setZoom });
  keys.current = { onClose, nav, zoomable, setZoom };
  const root = useRef<HTMLDivElement>(null);
  useDialog(root);
  // A quick sideways swipe on the file moves to the next or previous file of the message (not while zoomed in, where a swipe moves the picture).
  const from = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    start: (e: React.TouchEvent) => { from.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; },
    end: (e: React.TouchEvent) => {
      const a = from.current; from.current = null;
      const t = e.changedTouches[0];
      if (!a || !t || !nav || nav.count < 2 || zoom !== 0) return;
      const dx = t.clientX - a.x, dy = t.clientY - a.y;
      if (Math.abs(dx) > 90 && Math.abs(dy) < 45 && Math.abs(dx) > Math.abs(dy) * 2.5) nav.go(dx < 0 ? 1 : -1);
    },
  };
  useEffect(() => {
    // Opened from a tap on a picture inside a message, the keyboard is still in that message's frame; it must come to the viewer for Esc and the arrows.
    if (!root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true });
    const me = Symbol('viewer');
    stack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      const k = keys.current;
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea');
      if (e.key === 'Escape') { e.preventDefault(); k.onClose(); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight' && k.nav && k.nav.count > 1) { e.preventDefault(); k.nav.go(1); }
      else if (e.key === 'ArrowLeft' && k.nav && k.nav.count > 1) { e.preventDefault(); k.nav.go(-1); }
      else if (k.zoomable && (e.key === '+' || e.key === '=')) { e.preventDefault(); k.setZoom((z) => Math.min(ZOOMS.length - 1, z + 1)); }
      else if (k.zoomable && (e.key === '-' || e.key === '_')) { e.preventDefault(); k.setZoom((z) => Math.max(0, z - 1)); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); const i = stack.indexOf(me); if (i >= 0) stack.splice(i, 1); };
  }, []);
  return createPortal(
    <div ref={root} className="viewer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
      <div className="vh">
        <button className="btn" aria-label={closeLabel} onClick={onClose}><Icon n={back ? 'back' : 'x'} /></button>
        <div className="vt"><b>{title}</b><span>{sub}</span></div>
        {nav && nav.count > 1 && (
          <span className="vnav" role="group" aria-label="Other files in this message">
            <button className="btn" aria-label="Previous file" onClick={() => nav.go(-1)}><Icon n="chev" className="flip" /></button>
            <button className="btn" aria-label="Next file" onClick={() => nav.go(1)}><Icon n="chev" /></button>
          </span>
        )}
        {actions}
      </div>
      <div className="vb" onTouchStart={swipe.start} onTouchEnd={swipe.end}>{children}</div>
      {zoomable && (
        <div className="vzoom" role="group" aria-label="Zoom">
          <button aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))}><Icon n="minus" size={20} /></button>
          <span>{Math.round(ZOOMS[zoom] * 100)}%</span>
          <button aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}><Icon n="plus" size={20} /></button>
        </div>
      )}
    </div>,
    host,
  );
}

/** Save and share buttons for a file that is open. */
function useSaving(file: Opened | null) {
  const c = useC();
  // Asking the browser means making a copy of the file, so it is asked once per file and not on every redraw.
  const shareable = useMemo(() => !!file && !file.link && canShare(file), [file]);
  const share = async () => {
    if (!file) return;
    const r = await shareFile(file);
    if (r === 'failed') { downloadFile(file); c.toast('Saved to your downloads'); }
  };
  const actions = file && !file.link ? (
    <>
      {shareable && <button className="btn" aria-label="Save or share" onClick={() => void share()}><Icon n="share" /></button>}
      <button className="btn" aria-label="Download" onClick={() => downloadFile(file)}><Icon n="download" /></button>
    </>
  ) : null;
  return { shareable, share: () => void share(), actions };
}

/** A file of a message: fetched when opened, then shown by what it is. Next and previous move through the other files of the message. */
export function AttachmentViewer({ m, a: first, list, onClose }: { m: Mail; a: AttachmentRef; list: AttachmentRef[]; onClose: () => void }) {
  const c = useC();
  const files = useMemo(() => (list.some((x) => x.id === first.id) ? list : [first, ...list]), [list, first]);
  const [at, setAt] = useState(() => Math.max(0, files.findIndex((x) => x.id === first.id)));
  const a = files[at] ?? first;
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const [tries, setTries] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [broken, setBroken] = useState(false);
  const [entry, setEntry] = useState<Opened | null>(null); // a file taken out of a zip, opened on top

  useEffect(() => {
    let live = true;
    setLoad({ phase: 'loading' }); setBroken(false); setZoom(0); setEntry(null);
    c.openAttachment(m, a).then((file) => { if (live) setLoad({ phase: 'ready', file, id: a.id }); })
      .catch((e) => { if (live) setLoad({ phase: 'error', message: e instanceof Error ? e.message : 'Could not open this file', id: a.id }); });
    return () => { live = false; };
  }, [c, m, a, tries]);

  // Moving to another file shows the new one's name at once; what is on screen is the old file only until the new one has arrived.
  const file = load.phase === 'ready' && load.id === a.id ? load.file : null;
  const failed = load.phase === 'error' && load.id === a.id ? load : null;
  const how = file && !file.link ? viewable(a.name, file.type) : null;
  const saving = useSaving(file);
  const keys = passKeys(m, a);
  const nav = files.length > 1 ? { index: at, count: files.length, go: (d: number) => setAt((i) => (i + d + files.length) % files.length) } : undefined;

  return (
    <>
      <Shell title={a.name} sub={`${kindWord(fileKind(a.name, file?.type ?? a.contentType))}${a.size ? ` · ${fileSize(a.size)}` : ''}${nav ? ` · ${at + 1} of ${files.length}` : ''}`}
        onClose={onClose} actions={saving.actions} zoomable={(how === 'pdf' || how === 'image') && !broken} zoom={zoom} setZoom={setZoom} nav={nav}>
        {!file && !failed && <div className="vmsg"><span className="spin" aria-hidden="true" />Opening…</div>}
        {failed && <div className="vmsg"><b>Could not open this file</b><span>{failed.message}</span><button className="alt" onClick={() => setTries((n) => n + 1)}>Try again</button></div>}
        {file && <OpenedBody key={`${a.id}|${tries}`} file={file} name={a.name} kind={a.kind} keys={keys} zoom={ZOOMS[zoom]} shareable={saving.shareable} onShare={saving.share} onBroken={setBroken} onEntry={setEntry} />}
      </Shell>
      {entry && <EntryViewer file={entry} keys={[...keys, `in:${keys[0]}/${entry.name}`]} zipName={a.name} onClose={() => setEntry(null)} />}
    </>
  );
}

/** A file taken out of a zip, on top of the zip. */
function EntryViewer({ file, keys, zipName, onClose }: { file: Opened; keys: string[]; zipName: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(0);
  const [broken, setBroken] = useState(false);
  const [entry, setEntry] = useState<Opened | null>(null);
  const how = viewable(file.name, file.type);
  const saving = useSaving(file);
  return (
    <>
      <Shell title={file.name} sub={`In ${zipName} · ${fileSize(file.bytes.byteLength)}`} onClose={onClose} closeLabel="Back to the zip" back actions={saving.actions}
        zoomable={(how === 'pdf' || how === 'image') && !broken} zoom={zoom} setZoom={setZoom}>
        <OpenedBody file={file} name={file.name} keys={keys} zoom={ZOOMS[zoom]} shareable={saving.shareable} onShare={saving.share} onBroken={setBroken} onEntry={setEntry} />
      </Shell>
      {entry && <EntryViewer file={entry} keys={[...keys, `in:${keys[0]}/${entry.name}`]} zipName={file.name} onClose={() => setEntry(null)} />}
    </>
  );
}

/** A picture from inside a message's text, opened full size to look at, zoom and (when it came from an attachment or the message itself) save. */
export function PictureViewer({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(0);
  const [bad, setBad] = useState(false);
  const [file, setFile] = useState<Opened | null>(null);
  useEffect(() => {
    if (!src.startsWith('data:')) return;
    let live = true;
    fetch(src).then((r) => r.blob()).then(async (b) => { if (live) setFile({ name: saveName(/\.[a-z0-9]{2,4}$/i.test(name) ? name : `${name || 'picture'}.${(b.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, 'picture.png'), type: b.type || 'image/png', bytes: new Uint8Array(await b.arrayBuffer()) }); }).catch(() => {});
    return () => { live = false; };
  }, [src, name]);
  const saving = useSaving(file);
  const remote = /^https?:/i.test(src);
  return (
    <Shell title={name || 'Picture'} sub={remote ? 'From the web' : 'In the message'} onClose={onClose} zoomable={!bad} zoom={zoom} setZoom={setZoom}
      actions={remote ? <a className="btn" href={src} target="_blank" rel="noopener noreferrer" aria-label="Open in the browser"><Icon n="external" /></a> : saving.actions}>
      <Pic url={src} alt={name} zoom={ZOOMS[zoom]} onBad={() => setBad(true)} bad={bad} />
    </Shell>
  );
}

/** Shows an open file by what it is. */
function OpenedBody({ file, name, kind, keys, zoom, shareable, onShare, onBroken, onEntry }: {
  file: Opened; name: string; kind?: AttachmentRef['kind']; keys: string[]; zoom: number; shareable: boolean; onShare: () => void;
  onBroken: (b: boolean) => void; onEntry: (f: Opened) => void;
}) {
  if (file.link) return <div className="vmsg"><FileTile name={name} kind="link" big /><b>{name}</b><span>This is a link to a file in the cloud, not a file in the message.</span><a className="cta" href={file.link} target="_blank" rel="noopener noreferrer"><Icon n="external" size={18} />Open it</a></div>;
  const how = viewable(name, file.type);
  if (how === 'pdf') return <PdfPages file={file} name={name} keys={keys} zoom={zoom} shareable={shareable} onShare={onShare} onBroken={onBroken} />;
  if (how === 'image') return <ImageView file={file} zoom={zoom} />;
  if (how === 'text') return <TextView file={file} shareable={shareable} onShare={onShare} />;
  if (how === 'calendar') return <CalendarView file={file} name={name} shareable={shareable} onShare={onShare} />;
  if (how === 'contact') return <ContactView file={file} name={name} shareable={shareable} onShare={onShare} />;
  if (isZip(name, file.type)) return <ZipView file={file} name={name} keys={keys} onEntry={onEntry} shareable={shareable} onShare={onShare} />;
  return <Unviewable name={name} kind={kind} file={file} reason={null} onShare={shareable ? onShare : null} />;
}

const isZip = (name: string, type: string) => extOf(name) === 'zip' || /^application\/(x-)?zip(-compressed)?$/i.test(type);

/** A file Post does not draw itself (Word, Excel ...): the way out is Save, which on an iPhone offers every app that can open it. */
function Unviewable({ name, kind, file, reason, onShare }: { name: string; kind?: AttachmentRef['kind']; file: Opened; reason: string | null; onShare: (() => void) | null }) {
  const ext = extOf(name);
  return (
    <div className="vmsg">
      <FileTile name={name} kind={kind} big />
      <b>{file.name}</b>
      <span>{reason ?? `${kindWord(fileKind(name, file.type))}${ext ? ` (.${ext})` : ''}, ${fileSize(file.bytes.byteLength)}. Post cannot show this kind of file itself.`}</span>
      <div className="vbtns">
        {onShare && <button className="cta" onClick={onShare}><Icon n="share" size={18} />Save or open in…</button>}
        <button className={onShare ? 'alt' : 'cta'} onClick={() => downloadFile(file)}><Icon n="download" size={18} />Download</button>
      </div>
    </div>
  );
}

/** One picture at the zoom asked for; a picture the phone cannot draw says so. */
function Pic({ url, alt, zoom, onBad, bad }: { url: string; alt: string; zoom: number; onBad: () => void; bad: boolean }) {
  if (bad) return <div className="vmsg"><b>This picture cannot be shown here</b><span>Use Save, then open it in Photos.</span></div>;
  return <div className="vimg"><img src={url} alt={alt} style={zoom === 1 ? { maxWidth: '100%' } : { width: `${zoom * 100}%`, maxWidth: 'none' }} onError={onBad} /></div>;
}

function ImageView({ file, zoom }: { file: Opened; zoom: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: safeBlobType(mimeOf(file.name, file.type), file.name) }));
    setUrl(u); setBad(false);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? <Pic url={url} alt={file.name} zoom={zoom} bad={bad} onBad={() => setBad(true)} /> : null;
}

// ---- calendar invitations and contact cards ---------------------------------------------------------------------------------------------

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** What a .ics file is about, in a card: title, when, where, who. Saving it to the calendar is the share sheet's job. */
function CalendarView({ file, name, shareable, onShare }: { file: Opened; name: string; shareable: boolean; onShare: () => void }) {
  const events = useMemo(() => parseIcs(new TextDecoder('utf-8').decode(file.bytes.subarray(0, 400_000))).slice(0, 5), [file]);
  if (!events.length) return <TextView file={file} shareable={shareable} onShare={onShare} />;
  return (
    <div className="vcards">
      {events.map((e, i) => (
        <div key={i} className={`vcard${e.cancelled ? ' off' : ''}`}>
          <div className="vcard-top">
            <span className="cal-tile" aria-hidden="true"><b>{e.start ? e.start.wall.d : '?'}</b><small>{e.start ? MONTHS[e.start.wall.m - 1] : ''}</small></span>
            <div className="vcard-t">
              {(e.cancelled || e.method === 'REQUEST' || e.method === 'REPLY') && <span className={`vtag${e.cancelled ? ' bad' : ''}`}>{e.cancelled ? 'Cancelled' : e.method === 'REPLY' ? 'Answer to an invitation' : 'Invitation'}</span>}
              <b>{e.title || '(no title)'}</b>
              {e.start && <span>{describeWhen(e)}</span>}
            </div>
          </div>
          {(e.location || e.organizer || e.attendees > 0) && (
            <dl className="vcard-d">
              {e.location && <><dt>Where</dt><dd>{/^https?:\/\//i.test(e.location) ? <a href={e.location} target="_blank" rel="noopener noreferrer">{e.location}</a> : e.location}</dd></>}
              {e.organizer && <><dt>From</dt><dd>{e.organizer}</dd></>}
              {e.attendees > 0 && <><dt>Invited</dt><dd>{e.attendees === 1 ? '1 person' : `${e.attendees} people`}</dd></>}
            </dl>
          )}
          {e.description && <p className="vcard-n">{e.description}</p>}
        </div>
      ))}
      <div className="vbtns vcards-b">
        <button className="cta" onClick={shareable ? onShare : () => downloadFile(file)}><Icon n={shareable ? 'share' : 'download'} size={18} />Add to calendar</button>
        {shareable && <button className="alt" onClick={() => downloadFile(file)}><Icon n="download" size={18} />Download {name}</button>}
      </div>
    </div>
  );
}

/** A .vcf file: the person on it, with phone numbers that can be called. */
function ContactView({ file, name, shareable, onShare }: { file: Opened; name: string; shareable: boolean; onShare: () => void }) {
  const people = useMemo(() => parseVcf(new TextDecoder('utf-8').decode(file.bytes.subarray(0, 400_000))), [file]);
  if (!people.length) return <TextView file={file} shareable={shareable} onShare={onShare} />;
  return (
    <div className="vcards">
      {people.map((p, i) => (
        <div key={i} className="vcard">
          <div className="vcard-top">
            <span className="fi big" aria-hidden="true">{(p.name || '?').split(/\s+/).map((w) => [...w][0] ?? '').slice(0, 2).join('').toUpperCase()}</span>
            <div className="vcard-t"><b>{p.name || '(no name)'}</b>{(p.title || p.org) && <span>{[p.title, p.org].filter(Boolean).join(' · ')}</span>}</div>
          </div>
          <dl className="vcard-d">
            {p.phones.map((t) => <><dt>Phone</dt><dd><a href={`tel:${t.replace(/[^+\d]/g, '')}`}>{t}</a></dd></>)}
            {p.emails.map((t) => <><dt>Email</dt><dd>{t}</dd></>)}
            {p.address && <><dt>Address</dt><dd>{p.address}</dd></>}
          </dl>
          {p.note && <p className="vcard-n">{p.note}</p>}
        </div>
      ))}
      <div className="vbtns vcards-b">
        <button className="cta" onClick={shareable ? onShare : () => downloadFile(file)}><Icon n={shareable ? 'share' : 'download'} size={18} />Add to contacts</button>
        {shareable && <button className="alt" onClick={() => downloadFile(file)}><Icon n="download" size={18} />Download {name}</button>}
      </div>
    </div>
  );
}

const TEXT_LIMIT = 200_000;

function TextView({ file, shareable, onShare }: { file: Opened; shareable: boolean; onShare: () => void }) {
  const head = file.bytes.subarray(0, TEXT_LIMIT);
  if (head.includes(0)) return <Unviewable name={file.name} file={file} reason="This file is not plain text." onShare={shareable ? onShare : null} />;
  const text = new TextDecoder('utf-8').decode(head);
  return <div><pre className="vtext">{text}</pre>{file.bytes.byteLength > TEXT_LIMIT && <p className="note">Only the first part is shown here. Download the file to see all of it.</p>}</div>;
}

// ---- zip files --------------------------------------------------------------------------------------------------------------------------

const hidden = (e: ZipEntry) => e.dir || /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)(\/|$)/.test(e.name);
const leaf = (name: string) => name.split('/').filter(Boolean).pop() ?? name;

/** What is inside a zip. A tap opens a file in Post (and a locked zip asks for its password first). */
function ZipView({ file, name, keys, onEntry, shareable, onShare }: { file: Opened; name: string; keys: string[]; onEntry: (f: Opened) => void; shareable: boolean; onShare: () => void }) {
  const parsed = useMemo(() => { try { return { entries: zipList(file.bytes).filter((e) => !hidden(e)), error: null as string | null }; } catch (e) { return { entries: [] as ZipEntry[], error: e instanceof ZipError ? e.message : 'This is not a zip file.' }; } }, [file]);
  const { entries } = parsed;
  const locked = zipLocked(entries);
  const [pw, setPw] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState<number | 'pw' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // The smallest locked file is the quickest way to find out whether a password is the right one.
  const probe = useMemo(() => [...entries].filter((e) => e.encrypted && e.size > 0).sort((x, y) => x.packed - y.packed)[0], [entries]);
  const check = async (candidate: string, silent: boolean) => {
    if (!probe) { setPw(candidate); return; }
    setBusy('pw'); setWrong(false);
    try { await zipRead(file.bytes, probe, candidate); if (alive.current) { setPw(candidate); setWrong(false); } if (!silent) remember(candidate, keys); }
    catch (e) { if (alive.current && !silent) setWrong(!(e instanceof ZipError) || e.code === 'wrong-password'); if (!silent && e instanceof ZipError && e.code !== 'wrong-password') setProblem(e.message); }
    finally { if (alive.current) setBusy(null); }
  };
  useEffect(() => { const r = locked ? recall(keys) : undefined; if (r) void check(r, true); }, [file]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (e: ZipEntry) => {
    setProblem(null); setBusy(e.index);
    try {
      const bytes = await zipRead(file.bytes, e, pw ?? '');
      const n = saveName(leaf(e.name), 'file');
      if (alive.current) onEntry({ name: n, type: mimeOf(n), bytes });
    } catch (er) {
      if (alive.current) setProblem(er instanceof ZipError ? (er.code === 'password' || er.code === 'wrong-password' ? 'Type the password first.' : er.message) : 'Could not open this file.');
    } finally { if (alive.current) setBusy(null); }
  };

  if (parsed.error) return <Unviewable name={name} file={file} reason={parsed.error} onShare={shareable ? onShare : null} />;
  if (!entries.length) return <div className="vmsg"><b>This zip file is empty</b></div>;
  const total = entries.reduce((n, e) => n + e.size, 0);
  const closed = locked && pw === null;
  return (
    <div className="zip">
      {closed && <LockForm name={name} wrong={wrong} busy={busy === 'pw'} onSubmit={(v) => void check(v, false)} more={<button className="alt" type="button" onClick={() => downloadFile(file)}><Icon n="download" size={18} />Save the zip instead</button>} />}
      <div className="zhead"><b>{entries.length === 1 ? '1 file' : `${entries.length} files`}</b><span>{fileSize(total)} when unpacked{closed ? ' · locked' : ''}</span></div>
      {problem && <p className="note lockerr" role="alert">{problem}</p>}
      <div className="files zlist" role="group" aria-label={`Files in ${name}`}>
        {entries.map((e) => {
          const n = leaf(e.name), dir = e.name.slice(0, e.name.length - n.length - (e.dir ? 1 : 0)).replace(/\/$/, '');
          return (
            <button key={e.index} className="file" disabled={busy !== null} onClick={() => void open(e)} aria-label={`Open ${n}`}>
              <FileTile name={n} />
              <span className="fn"><b>{n}</b><span>{dir ? `${dir} · ` : ''}{fileSize(e.size)}{e.modified ? ` · ${e.modified.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span></span>
              {busy === e.index ? <span className="spin small" aria-hidden="true" /> : e.encrypted && pw === null ? <Icon n="lock" size={18} className="fc" /> : <Icon n="chev" size={18} className="fc" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- PDF pages -------------------------------------------------------------------------------------------------------------------------

type PdfState = { phase: 'opening' } | { phase: 'locked'; wrong: boolean } | { phase: 'failed' } | { phase: 'open'; doc: PdfDoc };

function PdfPages({ file, name, keys, zoom, shareable, onShare, onBroken }: { file: Opened; name: string; keys: string[]; zoom: number; shareable: boolean; onShare: () => void; onBroken: (b: boolean) => void }) {
  const [state, setState] = useState<PdfState>({ phase: 'opening' });
  // Tried first: the password used for this file before, or for another file from the same sender. A PDF that is not locked ignores it.
  const [password, setPassword] = useState<string | undefined>(() => recall(keys));
  const typed = useRef(false); // the password in use was typed just now, so it is worth remembering once it works
  const [attempt, setAttempt] = useState(0); // counts passwords typed, so the same wrong one typed twice is tried twice
  const [checking, setChecking] = useState(false);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let dead = false;
    let close: (() => void) | null = null;
    setState((s) => (s.phase === 'locked' && typed.current ? s : { phase: 'opening' }));
    openPdf(file.bytes, password).then((d) => {
      if (dead) { d.close(); return; }
      close = d.close;
      if (typed.current && password) remember(password, keys);
      typed.current = false; setChecking(false);
      setState({ phase: 'open', doc: d.doc });
    }, (e) => {
      if (dead) return;
      if (e instanceof PdfLocked) {
        // A remembered password that does not fit is dropped without a word, and the question is asked as if for the first time.
        const wrong = typed.current && e.wrong;
        if (!typed.current && password) setPassword(undefined);
        typed.current = false; setChecking(false);
        setState({ phase: 'locked', wrong });
      } else { setChecking(false); setState({ phase: 'failed' }); }
    });
    return () => { dead = true; close?.(); };
  }, [file, password, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { onBroken(state.phase !== 'open'); }, [state.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [state.phase]);

  if (state.phase === 'locked') {
    return <LockForm name={name} wrong={state.wrong} busy={checking} onSubmit={(v) => { typed.current = true; setChecking(true); setPassword(v); setAttempt((n) => n + 1); }}
      more={<>{shareable && <button className="alt" type="button" onClick={onShare}><Icon n="share" size={18} />Save or open in…</button>}<button className="alt" type="button" onClick={() => downloadFile(file)}><Icon n="download" size={18} />Download</button></>} />;
  }
  if (state.phase === 'failed') return <Unviewable name={name} file={file} reason="Post could not draw this PDF. Download it to open it in another app." onShare={shareable ? onShare : null} />;
  const doc = state.phase === 'open' ? state.doc : null;
  const w = Math.max(200, (width - 16) * zoom);
  return (
    <div ref={box} className="pdf">
      {!doc && <div className="vmsg"><span className="spin" aria-hidden="true" />{password && typed.current ? 'Unlocking…' : 'Drawing the pages…'}</div>}
      <div className="pdf-in" style={{ width: Math.max(width, w + 16) }}>
        {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => <PdfPage key={i} doc={doc} n={i + 1} width={w} />)}
      </div>
    </div>
  );
}

/** One page. It is drawn only while it is near the screen and wiped when it is far away, so a long PDF does not fill the phone's memory. */
function PdfPage({ doc, n, width }: { doc: PdfDoc; n: number; width: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [near, setNear] = useState(n <= 2);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvas.current;
    if (!near) { if (cv) { cv.width = 0; cv.height = 0; } return; }
    let dead = false;
    let task: { promise: Promise<unknown>; cancel(): void } | null = null;
    (async () => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      if (dead || !cv) return;
      setRatio(base.height / base.width);
      // Sharp on a phone (twice the pixels), but never more pixels than a phone can hold in one picture.
      let out = Math.min(window.devicePixelRatio || 1, 2);
      const area = (width / base.width) ** 2 * base.width * base.height;
      if (area * out * out > 12_000_000) out = Math.sqrt(12_000_000 / area);
      const viewport = page.getViewport({ scale: (width / base.width) * out });
      cv.width = Math.floor(viewport.width); cv.height = Math.floor(viewport.height);
      cv.style.width = `${width}px`; cv.style.height = `${Math.round(width * (base.height / base.width))}px`;
      task = page.render({ canvas: cv, viewport });
      await task.promise;
      page.cleanup();
      if (!dead) setFailed(false);
    })().catch((e) => { if (!dead && !/cancel/i.test(String(e?.name ?? e?.message ?? e))) setFailed(true); });
    return () => { dead = true; task?.cancel(); };
  }, [near, width, doc, n]);

  return (
    <div ref={wrap} className="pdf-page" style={{ width, height: Math.round(width * ratio) }}>
      <canvas ref={canvas} role="img" aria-label={`Page ${n} of ${doc.numPages}`} />
      {failed && <span className="pdf-fail">This page could not be drawn</span>}
    </div>
  );
}
