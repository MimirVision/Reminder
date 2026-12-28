import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { answerGoesTo, answerPeople } from '../core/answer.ts';
import { answerPlace, type Draft, type State } from '../core/controller.ts';
import { MAX_OUT_TOTAL, addPicked, totalBytes, type Picked } from '../core/files.ts';
import { FileTile } from './Attachments.tsx';
import { fileSize } from '../core/format.ts';
import { DRAFT_FIELDS, type AttachmentInfo, type DraftField, type OutFile } from '../core/graph.ts';
import { addresses, type Person } from '../core/people.ts';
import { checkBeforeSend, type SendIssue } from '../core/precheck.ts';
import { TEXT_SCALE } from '../core/settings.ts';
import { mailKey, type MailBody } from '../core/types.ts';
import { Icon, Sheet } from './ui.tsx';
import { back, go, labelOf, useC } from './ctx.tsx';
import { useKeyboardRoom } from './keyboard.ts';
import { Original } from './Original.tsx';
import { PeopleField } from './PeopleField.tsx';

type Parts = { to: string; cc: string; subject: string; text: string };
/**
 * Which parts of a draft differ from the draft as Outlook has it. A text that came back as plain text must not replace the formatted one when it
 * was left alone, and a name that went with an address must not be lost when only the subject was changed, so people are compared by address.
 */
const differs = (now: Parts, b: Parts): DraftField[] => {
  const out: DraftField[] = [];
  if (now.subject.trim() !== b.subject.trim()) out.push('subject');
  if (now.text !== b.text) out.push('body');
  if (addresses(now.to).join(',') !== addresses(b.to).join(',')) out.push('to');
  if (addresses(now.cc).join(',') !== addresses(b.cc).join(',')) out.push('cc');
  return out;
};

/** Where the writing goes on: in front of the signature when the text ends with it, at the end otherwise. */
const placeToWrite = (text: string, signature: string) => { const tail = signature ? `\n\n${signature}` : ''; return tail && text.endsWith(tail) ? text.length - tail.length : text.length; };
const NOBODY: Person[] = [];
/** The comma after the last person says nothing about who is in a field. */
const tidy = (people: string) => people.replace(/[\s,;]+$/, '');

/**
 * Writing. `mode: 'draft'` is a draft that is already at Outlook (made in another app, or left behind): it is opened as it is, edited, and sent
 * from here. `id` is then the draft's own id, and what you change is kept on this phone until you send it or save it to the draft. What is kept
 * for a draft, and for every answer, has a place of its own, apart from the new message being written: opening one never touches the others.
 *
 * The text grows with what is written and the screen scrolls as one page, so the whole screen is there to write on; an answer has the message it
 * answers under it.
 */
export function Compose({ s, mode, account, id, fill }: { s: State; mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft'; account?: string; id?: string; fill?: { to?: string; cc?: string; subject?: string; body?: string } }) {
  const c = useC();
  // The message being answered: one in the inbox on this phone, or one only seen in Outlook (a search result, an older message of a conversation).
  const original = useMemo(() => (id && account ? s.mail.find((m) => m.key === mailKey(account, id)) ?? c.remoteMail(account, id) : undefined), [s.mail, id, account]); // eslint-disable-line react-hooks/exhaustive-deps
  const answering = mode === 'reply' || mode === 'replyAll' || mode === 'forward';
  const [body, setBody] = useState<MailBody | null>(null);   // what the message being answered says
  const [bodyFailed, setBodyFailed] = useState(false);
  useEffect(() => {
    if (!original || !answering) return;
    let live = true;
    c.openBody(original).then((b) => { if (live) setBody(b); }, () => { if (live) setBodyFailed(true); });
    return () => { live = false; };
  }, [original?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [fresh] = useState(() => mode === 'new' && !c.loadDraft());   // a new message that was not begun earlier: it opens ready for the first name
  const first = useRef(true);
  const sent = useRef(false);
  const [from, setFrom] = useState(account ?? s.accounts[0]?.email ?? '');
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [bccIn, setBccIn] = useState('');   // Bcc typed here (a draft from Outlook shows the Bcc it has, read only, in `bcc`)
  // Who Outlook puts on an answer: they are put in the fields as soon as the message has been read (`filled`), where each of them can be taken out.
  const goesTo = useMemo(() => (original && (mode === 'reply' || mode === 'replyAll') ? answerGoesTo(mode, original, body) : null), [original, mode, body]);
  const [filled, setFilled] = useState(false);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<Person[]>(NOBODY);   // the ones you write to, the latest first
  useEffect(() => { let live = true; void c.people().then((p) => { if (live) setPeople(p); }); return () => { live = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [files, setFiles] = useState<OutFile[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const filesReady = useRef(false);   // the saved files have been looked at: only then may the draft's files be written
  const picker = useRef<HTMLInputElement>(null);
  const added = useRef<HTMLDivElement>(null);     // the list of files under the text
  const writing = useRef<HTMLTextAreaElement>(null);
  const copy = useRef<HTMLDivElement>(null);       // the same words, unseen, under the text: they make the field as tall as what is in it, and tell where the cursor is
  const page = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  /** Scrolls so that the line being written can be seen (the field is as tall as its text, so it is the page that has to move). */
  const reveal = () => {
    const el = writing.current, box = scroller.current, words = copy.current?.firstChild;
    if (!el || !box || !words || document.activeElement !== el) return;
    const line = parseFloat(getComputedStyle(el).lineHeight) || 24, pos = Math.min(el.selectionEnd, words.textContent?.length ?? 0);
    const range = document.createRange(); range.setStart(words, 0); range.setEnd(words, pos);
    const end = pos ? range.getBoundingClientRect().bottom + (el.value[pos - 1] === '\n' ? line : 0) : el.getBoundingClientRect().top + line + 10;
    const seen = box.getBoundingClientRect(), room = line * 0.6;
    if (end + room > seen.bottom) box.scrollTop += end + room - seen.bottom;
    else if (end - line < seen.top) box.scrollTop -= seen.top - end + line + room;
  };
  const keyboard = useKeyboardRoom(page, reveal);
  const startAt = useRef<number | null>(null);     // where the cursor goes once the text the message opens with is there
  const startWith = (t: string, at: number) => { startAt.current = t ? at : null; setText(t); };
  const [snips, setSnips] = useState(false);   // the list of quick replies is open
  // A draft from Outlook: read first (nothing to edit until it is), and what it was when it was read, to tell whether you changed anything.
  const [loaded, setLoaded] = useState<{ state: 'loading' | 'ready' | 'failed'; error?: string }>({ state: mode === 'draft' ? 'loading' : 'ready' });
  const [kept, setKept] = useState<AttachmentInfo[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const base = useRef<{ to: string; cc: string; subject: string; text: string; modified: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [leavingNew, setLeavingNew] = useState(false);   // Cancel on a message with something written: keep it as a draft, or throw it away
  const [saveError, setSaveError] = useState<string | null>(null);
  const [slips, setSlips] = useState<SendIssue[] | null>(null);   // what the last look before sending found, while the question about it is open
  // What was kept here for this draft is older than the draft at Outlook (it was changed over there since): which to go on with is asked, never guessed.
  const [conflict, setConflict] = useState(false);
  const slot = useMemo(() => (mode === 'new' || !account || !id ? undefined : mode === 'draft' ? { account, id } : answerPlace(mode, account, id)), [mode, account, id]);
  /** Keeps (or, with null, lets go of) the half-written text: a draft at Outlook and an answer each have a place of their own, a new message is the one being written. Never the wrong one. */
  const keep = (d: Draft | null) => { if (mode !== 'new' && !slot) return; c.saveDraft(d, slot); };

  /** Opens the draft at Outlook. What you had typed here and not saved comes back over it (the draft itself stays at Outlook as it was). */
  const openDraft = async () => {
    if (!slot) { setLoaded({ state: 'failed', error: 'This draft has no address.' }); return; }
    setLoaded({ state: 'loading' });
    try {
      const { content, files: have } = await c.openDraft(slot.account, slot.id);
      const b = { to: content.to.join(', '), cc: content.cc.join(', '), subject: content.subject, text: content.body, modified: content.modified };
      base.current = b;
      setFrom(slot.account); setBcc(content.bcc); setKept(have);
      const mine = c.loadDraft(slot);
      if (mine && mine.mode === 'draft' && mine.replyTo === slot.id) {
        setTo(mine.to); setCc(mine.cc); setShowCc(!!mine.cc); setSubject(mine.subject); setText(mine.body);
        setFiles(await c.loadDraftFiles(slot));
        // Asked only when it matters: a draft that Outlook touched since (its time moved on) but that says the same as what was kept needs no answer.
        if (mine.modified && content.modified && mine.modified !== content.modified && differs({ to: mine.to, cc: mine.cc, subject: mine.subject, text: mine.body }, b).length) setConflict(true);
      } else {
        setTo(b.to); setCc(b.cc); setShowCc(!!b.cc); setSubject(b.subject); setText(b.text);
        setFiles([]);
      }
      filesReady.current = true;
      setLoaded({ state: 'ready' });
    } catch (e) {
      setLoaded({ state: 'failed', error: e instanceof Error && e.message ? e.message : 'Could not open this draft.' });
    }
  };
  /** Whether anything differs from the draft as Outlook has it. */
  const changed = () => { const b = base.current; return !!b && (tidy(to) !== tidy(b.to) || tidy(cc) !== tidy(b.cc) || subject !== b.subject || text !== b.text || files.length > 0); };
  /** Which parts differ from the draft as Outlook has it: only those are written back. */
  const edited = (): DraftField[] => {
    const b = base.current;
    return b ? differs({ to, cc, subject, text }, b) : [...DRAFT_FIELDS];
  };
  /** Whether something has been written here that is worth keeping: what a message is opened with (who an answer is for, the signature) is not. */
  const written = () => {
    const t = text.trim();
    return (t !== '' && t !== (s.settings.signature ?? '').trim()) || files.length > 0 || ((mode === 'new' || mode === 'forward') && !!(to.trim() || cc.trim() || bccIn.trim())) || (mode === 'new' && !!subject.trim());
  };
  /** The question about a draft that changed at Outlook was answered: the Outlook version, or what was kept here. */
  const useOutlookVersion = () => {
    const b = base.current;
    setConflict(false);
    if (!b) return;
    setTo(b.to); setCc(b.cc); setShowCc(!!b.cc); setSubject(b.subject); setText(b.text); setFiles([]);
    keep(null);
  };
  const keepMine = () => {
    setConflict(false);
    const b = base.current;
    if (b) keep({ account: from, to, cc, subject, body: text, replyTo: id, mode, modified: b.modified }); // from now on these are changes to the draft as it is at Outlook now
  };

  // Start from a saved draft (so closing the app never loses what you wrote), or from the message being answered.
  useEffect(() => {
    if (!first.current) return; first.current = false;
    if (mode === 'draft') { void openDraft(); return; }
    const d = mode === 'new' || slot ? c.loadDraft(slot) : null;
    const signature = s.settings.signature ?? '';
    const filled = !!fill && !!(fill.to || fill.cc || fill.subject || fill.body);
    // A link in a message asks for a new message with something in it. A message you were already writing is never replaced by it: it is opened as it was.
    const writing = !!d && !!(d.to || d.cc || d.bcc || d.subject || d.body.trim());
    if (d && d.mode === mode && (mode === 'new' || d.replyTo === id) && (!filled || writing)) {
      if (filled) c.toast('You already have a message in progress. Finish or discard it first.');
      setFrom(answering && account ? account : d.account); setTo(d.to); setCc(d.cc); setBccIn(d.bcc ?? ''); setShowCc(!!d.cc || !!d.bcc); setShowBcc(!!d.bcc); setSubject(d.subject); setFilled(!!d.filled);
      startWith(d.body, placeToWrite(d.body, signature));
      void c.loadDraftFiles(slot).then((f) => { setFiles(f); filesReady.current = true; });
      return;
    }
    if (mode === 'new' || slot) void c.saveDraftFiles([], slot).then(() => { filesReady.current = true; }); // files kept for something that is not there any more do not belong to this one
    const sig = signature ? `\n\n${signature}` : '';
    if (mode === 'new') {
      if (filled && fill) { setTo(fill.to ?? ''); setCc(fill.cc ?? ''); setShowCc(!!fill.cc); setSubject(fill.subject ?? ''); }
      startWith(`${fill?.body ?? ''}${sig}`, (fill?.body ?? '').length);
      return;
    }
    if (original) {
      setSubject(`${mode === 'forward' ? 'Fwd' : 'Re'}: ${original.subject.replace(/^(re|fw|fwd|sv|vs):\s*/i, '')}`);
      if (goesTo) setTo(goesTo.to.join(', ')); // whoever wrote it, until more is known (below)
      startWith(sig, 0);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The message that is being answered has been read: everyone the answer goes to is put in the fields, once. What was typed before that stays.
  useEffect(() => {
    if (!goesTo || !body || filled) return;
    setFilled(true);
    const first = original!.fromAddress.toLowerCase(), typed = addresses(to).filter((a) => a !== first);
    if (mode === 'reply' && to.trim() && !addresses(to).includes(first)) return; // somebody else was chosen already
    setTo([...goesTo.to, ...typed.filter((a) => !goesTo.to.includes(a))].join(', '));
    if (goesTo.cc.length) { setCc([...goesTo.cc, ...addresses(cc).filter((a) => !goesTo.cc.includes(a))].join(', ')); setShowCc(true); }
  }, [body, filled]); // eslint-disable-line react-hooks/exhaustive-deps
  // The cursor starts where the writing does (above the signature, not below it). Once: from then on it is where the person puts it.
  useLayoutEffect(() => {
    const at = startAt.current;
    if (at === null || !text) return;
    startAt.current = null;
    writing.current?.setSelectionRange(at, at);
  }, [text]);
  useLayoutEffect(reveal, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kept about a second after you stop typing, and at once when Post is left or this screen is closed (below): a phone may stop an app that is not on screen without another word.
  const unkept = useRef<(() => void) | null>(null);
  const had = useRef(false);   // something has been written here (so an empty message now means it was all deleted, not that it has not been read yet)
  useEffect(() => {
    unkept.current = null;
    if (sent.current) return;
    if (mode !== 'draft' && !written()) { if (had.current) keep(null); return; }
    had.current = true;
    if (mode === 'draft') {
      // Only what you changed is kept: a draft that is as Outlook has it needs nothing saved on the phone (and nothing left over from an edit you took back).
      // While the question about a newer version at Outlook is open nothing is written: what was kept stays as it was, so the question comes again if it is not answered.
      if (loaded.state !== 'ready' || conflict) return;
      if (!changed()) { if (c.loadDraft(slot)) keep(null); return; }
    }
    // (Sent, saved or left in the meantime: nothing is kept then, or what was just sent would come back as a draft.)
    const save = () => { unkept.current = null; if (!sent.current) keep({ account: from, to, cc, ...(bccIn.trim() ? { bcc: bccIn } : {}), subject, body: text, replyTo: id, mode, ...(filled ? { filled: true } : {}), ...(mode === 'draft' && base.current ? { modified: base.current.modified } : {}) }); };
    unkept.current = save;
    const t = setTimeout(save, 800);
    return () => clearTimeout(t);
  }, [from, to, cc, bccIn, subject, text, files.length, loaded.state, conflict]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const now = () => unkept.current?.();
    const onVis = () => { if (document.visibilityState === 'hidden') now(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', now);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', now); now(); };
  }, []);

  // The files are kept next to the text, so they are still there after the app is closed.
  useEffect(() => {
    if (sent.current || !filesReady.current) return;
    if (mode !== 'new' && !slot) return;
    void c.saveDraftFiles(files, slot).then((ok) => { if (!ok) setProblems(['These files could not be saved on this device for later. Send the message before you close Post.']); });
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Files from the picker, a drop or a paste. Whatever cannot be added is said, and the rest is added. */
  const attach = async (list: ArrayLike<Picked>) => {
    const chosen = Array.from(list); // before anything else: the browser empties the picker's (and a drop's) list as soon as this handler returns
    if (!chosen.length) return;
    const r = await addPicked(files, chosen);
    setFiles(r.files);
    setProblems(r.problems);
  };
  const dropped = (e: React.DragEvent) => { e.preventDefault(); setDragging(false); void attach(e.dataTransfer.files); };

  // Who is suggested while a name is typed: the ones you write to first, then the people who wrote to you, then the rest that is not advertising.
  const lists = useMemo(() => {
    const inbox = (person: boolean) => s.mail.filter((m) => m.kind !== 'promo' && (m.kind === 'person') === person).map((m) => ({ address: m.fromAddress, name: m.fromName }));
    return [people, inbox(true), inbox(false)];
  }, [people, s.mail]);
  const taken = useMemo(() => new Set([...addresses(to), ...addresses(cc), ...addresses(bccIn)]), [to, cc, bccIn]);
  // The name on a tag in the To field: what the message being answered and the people above call that address. A name that is itself an address says who it goes to and could be a lie: not used.
  const names = useMemo(() => {
    const known = new Map<string, string>();
    const add = (address: string, name: string) => { const a = address.trim().toLowerCase(), n = name.trim(); if (a && n && !n.includes('@') && !known.has(a)) known.set(a, n); };
    if (original) add(original.fromAddress, original.fromName);
    for (const x of body ? [...body.to, ...body.cc] : []) add(x.address, x.name);
    for (const l of lists) for (const p of l) add(p.address, p.name);
    return known;
  }, [original, body, lists]);

  /** Puts a quick reply into the text where the cursor is (at the end when it has not been in the text). */
  const insert = (t: string) => {
    const el = writing.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    const before = text.slice(0, a), after = text.slice(b);
    const lead = before && !/\s$/.test(before) ? ' ' : '';
    setText(`${before}${lead}${t}${after}`);
    setSnips(false);
    const pos = (before + lead + t).length;
    setTimeout(() => { el?.focus(); el?.setSelectionRange(pos, pos); reveal(); }, 0);
  };

  const rcpt = addresses(to), ccs = addresses(cc);
  const said = text.trim() === (s.settings.signature ?? '').trim() ? '' : text.trim(); // a signature alone says nothing
  const canSend = !busy && !!from && (mode === 'reply' || mode === 'replyAll' ? !!id && (rcpt.length > 0 || ccs.length > 0 || !original) && (said.length > 0 || files.length > 0)
    : mode === 'forward' ? !!id && rcpt.length > 0
      : mode === 'draft' ? loaded.state === 'ready' && !conflict && !!id && (rcpt.length > 0 || ccs.length > 0 || bcc.length > 0) && (said.length > 0 || subject.trim().length > 0 || files.length > 0 || kept.length > 0)
        : rcpt.length > 0 && (said.length > 0 || subject.trim().length > 0 || files.length > 0));
  /** The Send button: a last look first (a forgotten attachment, no subject, a cut-off address), then the message goes. */
  const ask = () => {
    if (!canSend) return;
    if (s.settings.sendChecks) {
      const found = checkBeforeSend({ mode, subject, body: text, to, cc, bcc: bccIn, files: files.length, kept: kept.length });
      if (found.length) { setSlips(found); return; }
    }
    void send();
  };
  const send = async () => {
    setBusy(true);
    sent.current = true;
    const ok = await c.send({ account: from, kind: mode, to: rcpt, cc: ccs, ...(mode !== 'draft' && addresses(bccIn).length ? { bcc: addresses(bccIn) } : {}), subject: subject.trim(), body: text, replyTo: id, ...(original && goesTo ? answerPeople(mode as 'reply' | 'replyAll', original, goesTo, { to: rcpt, cc: ccs }, filled) : {}), ...(mode === 'draft' ? { edited: edited(), ...(base.current ? { modified: base.current.modified } : {}) } : {}) }, files);
    if (ok) {
      back();
      // Answering a conversation that is in the inbox archives it too, when that is what was asked for (it can be undone like any archive).
      if (s.settings.sendArchive && (mode === 'reply' || mode === 'replyAll') && original && s.mail.some((m) => m.key === original.key)) { const items = c.threadOf(original); if (items.length) void c.archive(items, 1); }
    } else { sent.current = false; setBusy(false); }
  };
  /** Leaving a draft you changed: keep the changes (and the files you added) in the draft at Outlook, or let them go (the draft stays at Outlook as it was). */
  const saveAndLeave = async () => {
    if (!slot) return;
    setBusy(true); setSaveError(null);
    try {
      await c.saveDraftEdits(slot.account, slot.id, { subject: subject.trim(), body: text, to: rcpt, cc: ccs, edited: edited() }, files);
      sent.current = true; keep(null);
      back();
    } catch (e) { setBusy(false); setSaveError(e instanceof Error && e.message ? e.message : 'Outlook would not take the changes.'); }
  };
  const discardAndLeave = () => { sent.current = true; keep(null); back(); };
  const cancel = () => {
    if (mode === 'draft') { if (loaded.state === 'ready' && changed()) setLeaving(true); else { sent.current = true; back(); } return; }
    if (written()) { setLeavingNew(true); return; }
    sent.current = true; keep(null); // nothing was written: nothing is kept
    back();
  };
  const total = totalBytes(files);
  const heading = mode === 'new' ? 'New message' : mode === 'draft' ? 'Draft' : mode === 'forward' ? 'Forward' : mode === 'replyAll' ? 'Reply all' : 'Reply';

  return (
    <div ref={page} className={`pg writing${answering ? ' answering' : ''}${keyboard ? ' kb' : ''}`} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canSend) { e.preventDefault(); ask(); } }} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }} onDrop={dropped}>
      <div className="nav">
        <button className="cancel" onClick={cancel}>Cancel</button>
        <h1 className="h3 nav-title">{heading}</h1>
        <button className="send" disabled={!canSend} onClick={ask}><Icon n="send" size={18} />Send</button>
      </div>
      <div className="scroll" ref={scroller}>
        {mode === 'draft' && loaded.state === 'loading' && <div className="skel" role="status" aria-label="Opening the draft"><span className="sk-l" style={{ width: '40%' }} /><span className="sk-l" style={{ width: '85%' }} /><span className="sk-l" style={{ width: '70%' }} /><span className="sk-l" style={{ width: '60%' }} /></div>}
        {mode === 'draft' && loaded.state === 'failed' && (
          <div className="empty">
            <span className="big">{loaded.error === 'This message has already been sent.' ? 'Already sent' : 'Could not open this draft'}</span>
            {loaded.error}
            <div className="ways">
              {loaded.error !== 'This message has already been sent.' && <button className="link" onClick={() => void openDraft()}>Try again</button>}
              <button className="link" onClick={() => back()}>Back</button>
            </div>
          </div>
        )}
        {(mode !== 'draft' || loaded.state === 'ready') && <>
        <div className="letter">
          <div className="fields">
            {/* An answer goes from the mailbox the message is in, and a draft from the one it is in: only a new message can choose. */}
            {s.accounts.length > 1 && (mode === 'new'
              ? <div className="f"><span className="k">From</span><select aria-label="Send from" value={from} onChange={(e) => setFrom(e.target.value)}>{s.accounts.map((a) => <option key={a.email} value={a.email}>{a.label} · {a.email}</option>)}</select><Icon n="down" /></div>
              : <div className="f slim"><span className="k">From</span><span className="ro cut">{labelOf(s, from)} · {from}</span></div>)}
            <PeopleField label="To" value={to} onChange={setTo} lists={lists} names={names} taken={taken} fixed={mode === 'replyAll' && !filled ? original?.fromAddress.toLowerCase() : undefined} placeholder={mode === 'new' ? 'Name or address' : ''} autoFocus={fresh && !fill?.to}>{!showCc && <button className="link" onClick={() => { setShowCc(true); setShowBcc(true); }}>{mode === 'draft' ? 'Cc' : 'Cc/Bcc'}</button>}</PeopleField>
            {mode === 'replyAll' && bodyFailed && !filled && <div className="f slim"><span className="k">And to</span><span className="ro">Everyone else who got it</span></div>}
            {showCc && <PeopleField label="Cc" value={cc} onChange={setCc} lists={lists} names={names} taken={taken}>{!showBcc && mode !== 'draft' && <button className="link" onClick={() => setShowBcc(true)}>Bcc</button>}</PeopleField>}
            {showBcc && mode !== 'draft' && <PeopleField label="Bcc" value={bccIn} onChange={setBccIn} lists={lists} names={names} taken={taken} />}
            {bcc.length > 0 && <div className="f slim"><span className="k">Bcc</span><span className="ro" aria-label={`Bcc: ${bcc.join(', ')}`}>{bcc.join(', ')}</span></div>}
            {/* The subject of an answer cannot be changed; it is above the message that is shown under the text. */}
            {mode !== 'reply' && mode !== 'replyAll' && <div className="f"><span className="k">Subject</span><input aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} enterKeyHint="next" onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); writing.current?.focus(); } }} /></div>}
          </div>
          <div className="write" style={{ fontSize: Math.max(16, Math.round(16 * TEXT_SCALE[s.settings.textSize])) }}>
            <textarea ref={writing} aria-label="Message" autoFocus={answering || (fresh && !!fill?.to)} value={text} onChange={(e) => setText(e.target.value)} onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void attach(e.clipboardData.files); } }} placeholder={mode === 'forward' ? 'Add a note (optional)' : 'Write your message'} />
            <div ref={copy} className="copy" aria-hidden="true">{`${text}\n`}</div>
          </div>
          {kept.length > 0 && (
            <div className="files out" role="list" aria-label="Files already on this draft">
              {kept.map((f) => (
                <div key={f.id} role="listitem" className="file">
                  <FileTile name={f.name} />
                  <span className="fn"><b>{f.name}</b><span>{fileSize(f.size)} · already on the draft</span></span>
                </div>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <div ref={added} className="files out" role="list" aria-label="Files to send">
              {files.map((f, i) => (
                <div key={`${f.name}-${i}`} role="listitem" className="file">
                  <FileTile name={f.name} />
                  <span className="fn"><b>{f.name}</b><span>{fileSize(f.bytes.byteLength)}</span></span>
                  <button type="button" className="rm" aria-label={`Remove ${f.name}`} onClick={() => { setFiles(files.filter((_, j) => j !== i)); setProblems([]); }}><Icon n="x" size={18} /></button>
                </div>
              ))}
            </div>
          )}
          {problems.map((p) => <p key={p} className="note warn" role="alert">{p}</p>)}
        </div>
        {original && answering && <Original s={s} m={original} body={body} failed={bodyFailed} forward={mode === 'forward'} />}
        {mode === 'draft' && <p className="note">This draft is in Outlook. If you change its text it becomes plain text: formatting and pictures in it are lost, files stay on it. Your changes are kept on this device until you send or save them.</p>}
        {mode === 'new' && !s.accounts.length && <button className="cta" onClick={() => go({ name: 'accounts' })}>Add an account first</button>}
        </>}
      </div>
      {/* What can be added stays in view under the text (right above the keyboard), however long the text or the message under it is. */}
      {(mode !== 'draft' || loaded.state === 'ready') && (
        <div className="adds" role="toolbar" aria-label="Add to the message">
          <input ref={picker} type="file" multiple hidden aria-label="Choose files to attach" onChange={(e) => { void attach(e.target.files ?? []); e.target.value = ''; }} />
          <button type="button" onClick={() => picker.current?.click()}><Icon n="paperclip" size={20} />Attach</button>
          {s.settings.snippets.length > 0 && <button type="button" onClick={() => setSnips(true)}><Icon n="bolt" size={20} />Quick reply</button>}
          {files.length > 0 && <button type="button" className="total" aria-label={`${files.length === 1 ? '1 file' : `${files.length} files`}, ${fileSize(total)} of at most ${fileSize(MAX_OUT_TOTAL)}. Show`} onClick={() => added.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>{files.length === 1 ? '1 file' : `${files.length} files`}<span> · {fileSize(total)}</span></button>}
        </div>
      )}
      {dragging && <div className="dropzone" aria-hidden="true"><Icon n="paperclip" size={34} />Drop files to attach them</div>}
      {leaving && (
        <Sheet title="Keep your changes?" must={busy} onClose={() => setLeaving(false)}>
          <div className="card">
            <button className="it" disabled={busy} onClick={() => void saveAndLeave()}><span className="ico"><Icon n="check" /></span><span className="rw">Save to the draft<small>The draft stays in Outlook with your changes</small></span></button>
            <button className="it danger" disabled={busy} onClick={discardAndLeave}><span className="ico"><Icon n="trash" /></span><span className="rw">Throw the changes away<small>The draft stays in Outlook as it was</small></span></button>
            <button className="it" disabled={busy} onClick={() => setLeaving(false)}><span className="ico"><Icon n="edit" /></span>Keep writing</button>
          </div>
          {files.length > 0 && <p className="note">The {files.length === 1 ? 'file' : `${files.length} files`} you added here {files.length === 1 ? 'is' : 'are'} attached to the draft as well. A big file can take a while: keep Post open until this closes.</p>}
          {busy && <p className="note" role="status">Saving to the draft…</p>}
          {saveError && <p className="note warn" role="alert">Could not save: {saveError} Your changes are still here.</p>}
        </Sheet>
      )}
      {leavingNew && (
        <Sheet title="Keep this message?" onClose={() => setLeavingNew(false)}>
          <div className="card">
            <button className="it" onClick={() => back()}><span className="ico"><Icon n="check" /></span><span className="rw">Save as a draft<small>{mode === 'new' ? 'It is here the next time you write a message' : 'It is here when you answer this message again, and in Drafts'}</small></span></button>
            <button className="it danger" onClick={() => { sent.current = true; keep(null); back(); }}><span className="ico"><Icon n="trash" /></span><span className="rw">Discard<small>The text and files are thrown away</small></span></button>
            <button className="it" onClick={() => setLeavingNew(false)}><span className="ico"><Icon n="edit" /></span>Keep writing</button>
          </div>
        </Sheet>
      )}
      {snips && (
        <Sheet title="Quick reply" onClose={() => setSnips(false)} action={<button className="link" onClick={() => { setSnips(false); go({ name: 'settings', page: 'snippets' }); }}>Edit</button>}>
          <div className="card">
            {s.settings.snippets.map((x) => <button key={x.name} className="it" onClick={() => insert(x.text)}><span className="ico"><Icon n="bolt" /></span><span className="rw">{x.name}<small className="snip-t">{x.text}</small></span></button>)}
          </div>
        </Sheet>
      )}
      {slips && (
        <Sheet title="Before you send" onClose={() => setSlips(null)}>
          <div className="card">
            {slips.map((x) => <div key={x.title} className="it"><span className="ico warnico"><Icon n="warn" /></span><span className="rw">{x.title}<small>{x.detail}</small></span></div>)}
          </div>
          <div className="btns">
            <button className="p" onClick={() => setSlips(null)}>Go back</button>
            <button className="q" onClick={() => { setSlips(null); void send(); }}>Send anyway</button>
          </div>
        </Sheet>
      )}
      {conflict && (
        <Sheet title="Draft changed in Outlook" must onClose={() => {}}>
          <p className="note">You changed this draft on this device and left without saving. Since then it has been changed somewhere else too. Which one do you want to go on with?</p>
          <div className="card">
            <button className="it" onClick={useOutlookVersion}><span className="ico"><Icon n="refresh" /></span><span className="rw">Use the one in Outlook<small>The changes you made on this device are thrown away</small></span></button>
            <button className="it" onClick={keepMine}><span className="ico"><Icon n="edit" /></span><span className="rw">Keep my changes<small>Everything you see here replaces the draft in Outlook when you send or save</small></span></button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
