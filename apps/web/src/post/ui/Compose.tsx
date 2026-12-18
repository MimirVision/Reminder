import { useEffect, useMemo, useRef, useState } from 'react';
import type { Draft, State } from '../core/controller.ts';
import { MAX_OUT_TOTAL, addPicked, tileLabel, totalBytes, type Picked } from '../core/files.ts';
import { displayName, fileSize, initials } from '../core/format.ts';
import { DRAFT_FIELDS, type AttachmentInfo, type DraftField, type OutFile } from '../core/graph.ts';
import { checkBeforeSend, type SendIssue } from '../core/precheck.ts';
import { isMine } from '../core/threads.ts';
import { mailKey } from '../core/types.ts';
import { Icon, Sheet, avatarHue } from './ui.tsx';
import { back, go, labelOf, useC } from './ctx.tsx';

// No "@" inside the parts and a length limit on each, so that a long pasted text (or "a@a@a@..." ) is read in one quick pass instead of freezing the page.
const EMAIL = /[^\s,;<>()"@]{1,64}@[^\s,;<>()"@]{1,255}\.[^\s,;<>()"@]{1,63}/g;
const addresses = (s: string) => [...new Set((s.match(EMAIL) ?? []).map((x) => x.toLowerCase()))];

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

/**
 * Writing. `mode: 'draft'` is a draft that is already at Outlook (made in another app, or left behind): it is opened as it is, edited, and sent
 * from here. `id` is then the draft's own id, and what you change is kept on this phone until you send it or save it to the draft. What is kept
 * for a draft has a place of its own, apart from the message being written (new, reply, forward): opening one never touches the other.
 */
export function Compose({ s, mode, account, id, fill }: { s: State; mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft'; account?: string; id?: string; fill?: { to?: string; cc?: string; subject?: string; body?: string } }) {
  const c = useC();
  // The message being answered: one in the inbox on this phone, or one only seen in Outlook (a search result, an older message of a conversation).
  const original = useMemo(() => (id && account ? s.mail.find((m) => m.key === mailKey(account, id)) ?? c.remoteMail(account, id) : undefined), [s.mail, id, account]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  const sent = useRef(false);
  const [from, setFrom] = useState(account ?? s.accounts[0]?.email ?? '');
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [bccIn, setBccIn] = useState('');   // Bcc typed here (a draft from Outlook shows the Bcc it has, read only, in `bcc`)
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<'to' | 'cc' | 'bcc' | null>(null);
  const [files, setFiles] = useState<OutFile[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const filesReady = useRef(false);   // the saved files have been looked at: only then may the draft's files be written
  const picker = useRef<HTMLInputElement>(null);
  const writing = useRef<HTMLTextAreaElement>(null);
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
  const slot = useMemo(() => (mode === 'draft' && account && id ? { account, id } : undefined), [mode, account, id]);
  /** Keeps (or, with null, lets go of) the half-written text: the draft's own place for a draft at Outlook, the message being written otherwise. Never the wrong one. */
  const keep = (d: Draft | null) => { if (mode === 'draft' && !slot) return; c.saveDraft(d, slot); };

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
  const changed = () => { const b = base.current; return !!b && (to !== b.to || cc !== b.cc || subject !== b.subject || text !== b.text || files.length > 0); };
  /** Which parts differ from the draft as Outlook has it: only those are written back. */
  const edited = (): DraftField[] => {
    const b = base.current;
    return b ? differs({ to, cc, subject, text }, b) : [...DRAFT_FIELDS];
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
    const d = c.loadDraft();
    const filled = !!fill && !!(fill.to || fill.cc || fill.subject || fill.body);
    // A link in a message asks for a new message with something in it. A message you were already writing is never replaced by it: it is opened as it was.
    const writing = !!d && !!(d.to || d.cc || d.bcc || d.subject || d.body.trim());
    if (d && d.mode === mode && (mode === 'new' || d.replyTo === id) && (!filled || writing)) {
      if (filled) c.toast('You already have a message in progress. Finish or discard it first.');
      setFrom(d.account); setTo(d.to); setCc(d.cc); setBccIn(d.bcc ?? ''); setShowCc(!!d.cc || !!d.bcc); setSubject(d.subject); setText(d.body);
      void c.loadDraftFiles().then((f) => { setFiles(f); filesReady.current = true; });
      return;
    }
    void c.saveDraftFiles([]).then(() => { filesReady.current = true; }); // files kept for some other draft do not belong to this one
    if (mode === 'new') {
      const sig = s.settings.signature ? `\n\n${s.settings.signature}` : '';
      if (filled && fill) { setTo(fill.to ?? ''); setCc(fill.cc ?? ''); setShowCc(!!fill.cc); setSubject(fill.subject ?? ''); setText(`${fill.body ?? ''}${sig}`); } else if (sig) setText(sig);
      return;
    }
    if (original) {
      setSubject(`${mode === 'forward' ? 'Fwd' : 'Re'}: ${original.subject.replace(/^(re|fw|fwd|sv|vs):\s*/i, '')}`);
      // Answering something you wrote yourself goes to the people you wrote it to, not to you.
      if (mode !== 'forward') { if (isMine(original)) void c.openBody(original).then((b) => setTo((cur) => cur || b.to.map((r) => r.address).join(', '))).catch(() => {}); else setTo(original.fromAddress); }
      if (s.settings.signature) setText(`\n\n${s.settings.signature}`);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave about a second after you stop typing.
  useEffect(() => {
    if (sent.current || !(to || cc || bccIn || subject || text.trim() || files.length)) return;
    if (mode === 'draft') {
      // Only what you changed is kept: a draft that is as Outlook has it needs nothing saved on the phone (and nothing left over from an edit you took back).
      // While the question about a newer version at Outlook is open nothing is written: what was kept stays as it was, so the question comes again if it is not answered.
      if (loaded.state !== 'ready' || conflict) return;
      if (!changed()) { if (c.loadDraft(slot)) keep(null); return; }
    }
    // (Sent, saved or left in the meantime: nothing is kept then, or what was just sent would come back as a draft.)
    const t = setTimeout(() => { if (!sent.current) keep({ account: from, to, cc, ...(bccIn.trim() ? { bcc: bccIn } : {}), subject, body: text, replyTo: id, mode, ...(mode === 'draft' && base.current ? { modified: base.current.modified } : {}) }); }, 800);
    return () => clearTimeout(t);
  }, [from, to, cc, bccIn, subject, text, files.length, loaded.state, conflict]); // eslint-disable-line react-hooks/exhaustive-deps

  // The files are kept next to the text, so they are still there after the app is closed.
  useEffect(() => {
    if (sent.current || !filesReady.current) return;
    if (mode === 'draft' && !slot) return;
    void c.saveDraftFiles(files, slot).then((ok) => { if (!ok) setProblems(['These files could not be saved on this phone for later. Send the message before you close Post.']); });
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

  const field = focus === 'cc' ? cc : focus === 'bcc' ? bccIn : to;
  const lastWord = field.split(/[,;\s]+/).pop() ?? '';
  const suggestions = useMemo(() => {
    if (!focus || lastWord.length < 2 || lastWord.includes('@')) return [];
    const q = lastWord.toLowerCase();
    const seen = new Map<string, string>();
    for (const m of s.mail) if (!seen.has(m.fromAddress) && `${m.fromName} ${m.fromAddress}`.toLowerCase().includes(q)) seen.set(m.fromAddress, m.fromName);
    // People you have written to (Sent Items) come after the ones who wrote to you: they have no name here, only an address.
    for (const a of c.contacts()) if (!seen.has(a) && a.includes(q)) seen.set(a, '');
    return [...seen].slice(0, 5);
  }, [focus, lastWord, s.mail]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (addr: string) => { const next = field.replace(/[^,;\s]*$/, '') + addr + ', '; if (focus === 'cc') setCc(next); else if (focus === 'bcc') setBccIn(next); else setTo(next); };

  /** Puts a quick reply into the text where the cursor is (at the end when it has not been in the text). */
  const insert = (t: string) => {
    const el = writing.current;
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length;
    const before = text.slice(0, a), after = text.slice(b);
    const lead = before && !/\s$/.test(before) ? ' ' : '';
    setText(`${before}${lead}${t}${after}`);
    setSnips(false);
    const pos = (before + lead + t).length;
    setTimeout(() => { el?.focus(); el?.setSelectionRange(pos, pos); }, 0);
  };

  const rcpt = addresses(to);
  const body = text.trim();
  const canSend = !busy && !!from && (mode === 'reply' || mode === 'replyAll' ? !!id && (body.length > 0 || files.length > 0)
    : mode === 'forward' ? !!id && rcpt.length > 0
      : mode === 'draft' ? loaded.state === 'ready' && !conflict && !!id && (rcpt.length > 0 || addresses(cc).length > 0 || bcc.length > 0) && (body.length > 0 || subject.trim().length > 0 || files.length > 0 || kept.length > 0)
        : rcpt.length > 0 && (body.length > 0 || subject.trim().length > 0 || files.length > 0));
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
    const ok = await c.send({ account: from, kind: mode, to: rcpt, cc: addresses(cc), ...(mode !== 'draft' && addresses(bccIn).length ? { bcc: addresses(bccIn) } : {}), subject: subject.trim(), body: text, replyTo: id, ...(mode === 'draft' ? { edited: edited(), ...(base.current ? { modified: base.current.modified } : {}) } : {}) }, files);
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
      await c.saveDraftEdits(slot.account, slot.id, { subject: subject.trim(), body: text, to: rcpt, cc: addresses(cc), edited: edited() }, files);
      sent.current = true; keep(null);
      back();
    } catch (e) { setBusy(false); setSaveError(e instanceof Error && e.message ? e.message : 'Outlook would not take the changes.'); }
  };
  const discardAndLeave = () => { sent.current = true; keep(null); back(); };
  const cancel = () => {
    if (mode === 'draft') { if (loaded.state === 'ready' && changed()) setLeaving(true); else { sent.current = true; back(); } return; }
    if (text.trim() || files.length) { setLeavingNew(true); return; }
    back();
  };
  const total = totalBytes(files);
  const heading = mode === 'new' ? 'New message' : mode === 'draft' ? 'Draft' : mode === 'forward' ? 'Forward' : mode === 'replyAll' ? 'Reply all' : 'Reply';

  return (
    <div className="pg" onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canSend) { e.preventDefault(); ask(); } }} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }} onDrop={dropped}>
      <div className="nav">
        <button className="cancel" onClick={cancel}>Cancel</button>
        <span className="sp" style={{ textAlign: 'center' }}><h1 className="h3 nav-title">{heading}</h1></span>
        <button type="button" className="btn att" aria-label={files.length ? `Attach more files (${files.length} attached)` : 'Attach files'} onClick={() => picker.current?.click()}><Icon n="paperclip" />{files.length > 0 && <span className="cnt" aria-hidden="true">{files.length}</span>}</button>
        <button className="send" disabled={!canSend} onClick={ask}><Icon n="send" size={18} />Send</button>
      </div>
      <div className="scroll">
        {mode === 'draft' && loaded.state === 'loading' && <div role="status" aria-label="Opening the draft" style={{ padding: '18px 20px' }}><span className="sk-l" style={{ width: '40%' }} /><span className="sk-l" style={{ width: '85%' }} /><span className="sk-l" style={{ width: '70%' }} /><span className="sk-l" style={{ width: '60%' }} /></div>}
        {mode === 'draft' && loaded.state === 'failed' && (
          <div className="empty">
            <span className="big">{loaded.error === 'This message has already been sent.' ? 'Already sent' : 'Could not open this draft'}</span>
            {loaded.error}
            <div style={{ marginTop: 14, display: 'flex', gap: 18, justifyContent: 'center' }}>
              {loaded.error !== 'This message has already been sent.' && <button className="link" onClick={() => void openDraft()}>Try again</button>}
              <button className="link" onClick={() => back()}>Back</button>
            </div>
          </div>
        )}
        {(mode !== 'draft' || loaded.state === 'ready') && <>
        <div className="fields">
          {s.accounts.length > 1 && <div className="f"><span className="k">From</span><select aria-label="Send from" disabled={mode === 'draft'} value={from} onChange={(e) => setFrom(e.target.value)}>{s.accounts.map((a) => <option key={a.email} value={a.email}>{a.label} · {a.email}</option>)}</select></div>}
          <div className="f"><span className="k">To</span><input aria-label="To" inputMode="email" autoCapitalize="none" autoCorrect="off" value={to} onChange={(e) => setTo(e.target.value)} onFocus={() => setFocus('to')} onBlur={() => setTimeout(() => setFocus(null), 150)} placeholder={mode === 'new' ? 'name@example.com' : ''} />{!showCc && <button className="link" onClick={() => setShowCc(true)} style={{ minHeight: 44 }}>{mode === 'draft' ? 'Cc' : 'Cc/Bcc'}</button>}</div>
          {showCc && <div className="f"><span className="k">Cc</span><input aria-label="Cc" inputMode="email" autoCapitalize="none" autoCorrect="off" value={cc} onChange={(e) => setCc(e.target.value)} onFocus={() => setFocus('cc')} onBlur={() => setTimeout(() => setFocus(null), 150)} /></div>}
          {showCc && mode !== 'draft' && <div className="f"><span className="k">Bcc</span><input aria-label="Bcc" inputMode="email" autoCapitalize="none" autoCorrect="off" value={bccIn} onChange={(e) => setBccIn(e.target.value)} onFocus={() => setFocus('bcc')} onBlur={() => setTimeout(() => setFocus(null), 150)} /></div>}
          {bcc.length > 0 && <div className="f"><span className="k">Bcc</span><span className="ro" aria-label={`Bcc: ${bcc.join(', ')}`}>{bcc.join(', ')}</span></div>}
          <div className="f"><span className="k">Subject</span><input aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={mode === 'reply' || mode === 'replyAll'} /></div>
        </div>
        {suggestions.length > 0 && (
          <div className="sugg" role="listbox" aria-label="Suggestions">
            {suggestions.map(([addr, name]) => <button key={addr} className="sg" role="option" aria-selected="false" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(addr)}><div className="av small" style={avatarHue(addr, name)}>{initials(name, addr)}</div><div><b>{displayName(name, addr)}</b><span>{addr}</span></div></button>)}
          </div>
        )}
        <div className="write"><textarea ref={writing} aria-label="Message" autoFocus={mode === 'reply' || mode === 'replyAll' || mode === 'forward'} value={text} onChange={(e) => setText(e.target.value)} onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void attach(e.clipboardData.files); } }} placeholder={mode === 'forward' ? 'Add a note (optional)' : 'Write your message'} /></div>
        <div className="attach">
          <input ref={picker} type="file" multiple hidden aria-label="Choose files to attach" onChange={(e) => { void attach(e.target.files ?? []); e.target.value = ''; }} />
          <button type="button" className="attach-btn" onClick={() => picker.current?.click()}><Icon n="paperclip" size={20} />Attach files</button>
          {s.settings.snippets.length > 0 && <button type="button" className="attach-btn" onClick={() => setSnips(true)}><Icon n="reply" size={20} />Quick reply</button>}
          {files.length > 0 && <span className="attach-total">{files.length === 1 ? '1 file' : `${files.length} files`} · {fileSize(total)} of {fileSize(MAX_OUT_TOTAL)}</span>}
        </div>
        {kept.length > 0 && (
          <div className="files out" role="list" aria-label="Files already on this draft">
            {kept.map((f) => (
              <div key={f.id} role="listitem" className="file">
                <span className="fi">{tileLabel(f.name)}</span>
                <span className="fn"><b>{f.name}</b><span>{fileSize(f.size)} · already on the draft</span></span>
              </div>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <div className="files out" role="list" aria-label="Files to send">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} role="listitem" className="file">
                <span className="fi">{tileLabel(f.name)}</span>
                <span className="fn"><b>{f.name}</b><span>{fileSize(f.bytes.byteLength)}</span></span>
                <button type="button" className="rm" aria-label={`Remove ${f.name}`} onClick={() => { setFiles(files.filter((_, j) => j !== i)); setProblems([]); }}><Icon n="x" size={18} /></button>
              </div>
            ))}
          </div>
        )}
        {problems.map((p) => <p key={p} className="note warn" role="alert">{p}</p>)}
        {original && (mode === 'reply' || mode === 'replyAll' || mode === 'forward') && <p className="note">The original message is added below your text automatically, like a normal reply. Sending from {labelOf(s, from)}.</p>}
        {mode === 'draft'
          ? <p className="note" style={{ marginTop: 6 }}>{s.settings.undoSend ? `You get ${s.settings.undoSend} seconds to undo after tapping Send. ` : ''}This draft is kept in Outlook. If you change its text, Post saves it as plain text, so formatting and pictures in the text are lost; files already on it stay on it. What you change is kept on this phone until you send it or save it.</p>
          : <p className="note" style={{ marginTop: 6 }}>{s.settings.undoSend ? `You get ${s.settings.undoSend} seconds to undo after tapping Send. ` : ''}Your draft is saved on this device as you type.</p>}
        {dragging && <div className="dropzone" aria-hidden="true"><Icon n="paperclip" size={34} />Drop files to attach them</div>}
        {mode === 'new' && !s.accounts.length && <button className="cta" style={{ margin: 16, width: 'calc(100% - 32px)' }} onClick={() => go({ name: 'accounts' })}>Add an account first</button>}
        </>}
      </div>
      {leaving && (
        <Sheet title="Keep your changes?" onClose={() => { if (!busy) setLeaving(false); }}>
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
            <button className="it" onClick={() => back()}><span className="ico"><Icon n="check" /></span><span className="rw">Save as a draft<small>It is here the next time you write a message</small></span></button>
            <button className="it danger" onClick={() => { sent.current = true; c.saveDraft(null); void c.saveDraftFiles([]); back(); }}><span className="ico"><Icon n="trash" /></span><span className="rw">Discard<small>The text and files are thrown away</small></span></button>
            <button className="it" onClick={() => setLeavingNew(false)}><span className="ico"><Icon n="edit" /></span>Keep writing</button>
          </div>
        </Sheet>
      )}
      {snips && (
        <Sheet title="Quick reply" onClose={() => setSnips(false)} action={<button className="link" onClick={() => { setSnips(false); go({ name: 'settings', page: 'snippets' }); }}>Edit</button>}>
          <div className="card">
            {s.settings.snippets.map((x) => <button key={x.name} className="it" onClick={() => insert(x.text)}><span className="ico"><Icon n="reply" /></span><span className="rw">{x.name}<small className="snip-t">{x.text}</small></span></button>)}
          </div>
        </Sheet>
      )}
      {slips && (
        <Sheet title="Before you send" onClose={() => setSlips(null)}>
          <div className="card">
            {slips.map((x) => <div key={x.title} className="it"><span className="ico warnico"><Icon n="warn" /></span><span className="rw">{x.title}<small>{x.detail}</small></span></div>)}
          </div>
          <div className="btns" style={{ marginTop: 14 }}>
            <button className="p" onClick={() => setSlips(null)}>Go back</button>
            <button className="q" onClick={() => { setSlips(null); void send(); }}>Send anyway</button>
          </div>
        </Sheet>
      )}
      {conflict && (
        <Sheet title="Draft changed in Outlook" onClose={() => {}}>
          <p className="note" style={{ marginTop: 0 }}>You changed this draft on this phone and left without saving. Since then it has been changed somewhere else too. Which one do you want to go on with?</p>
          <div className="card">
            <button className="it" onClick={useOutlookVersion}><span className="ico"><Icon n="refresh" /></span><span className="rw">Use the one in Outlook<small>The changes you made on this phone are thrown away</small></span></button>
            <button className="it" onClick={keepMine}><span className="ico"><Icon n="edit" /></span><span className="rw">Keep my changes<small>Everything you see here replaces the draft in Outlook when you send or save</small></span></button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
