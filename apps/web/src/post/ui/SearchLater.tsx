import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { keepSpot, spotOf } from './scrollMemory.ts';
import type { Found, State } from '../core/controller.ts';
import { replyLaterThreads, SEARCH_TOP_MAX } from '../core/controller.ts';
import { ARCHIVE_WAY, DELETE_WAY, FOLDER_NAME, placeActions } from '../core/folders.ts';
import { displayName, initials } from '../core/format.ts';
import type { Person } from '../core/people.ts';
import { fold, outlookQuery } from '../core/search.ts';
import type { FolderKind, Mail } from '../core/types.ts';
import { avatarHue, EmptyIcon, Icon } from './ui.tsx';
import { Row, SwipeRow } from './Inbox.tsx';
import { MoveSheet, moveWay } from './Move.tsx';
import { useCarry } from './Carry.tsx';
import { TabHead, Tabs } from './Tabs.tsx';
import { PickBar, pickedTitle, PickTools } from './Selecting.tsx';
import { keepSearch, openedFromSearch, searchKept, touchSearch, type Answer } from './searchKeep.ts';
import { forgetSearch, forgetSearches, loadRecent, rememberSearch } from './recent.ts';
import { go, openMail, useC, useNow } from './ctx.tsx';

/** What is looked for most, one tap away: how it is said, and what it is in the words the search field understands. */
const QUICK = [['mail', 'Unread', 'is:unread'], ['flag', 'Flagged', 'is:flagged'], ['paperclip', 'With files', 'has:attachment'], ['clock', 'Last 7 days', 'after:7d']] as const;

/** How long after the last letter Outlook is asked (Enter asks at once). */
const ASK_AFTER_MS = 450;

/**
 * Search. The inbox on this phone answers while you type; the rest (every folder of every mailbox, and the text inside the messages) is asked at
 * Outlook by itself as soon as you stop, and comes in under it.
 */
export function Search({ s, q: initial, pane = false }: { s: State; q: string; pane?: boolean }) {
  const c = useC();
  const back = searchKept(); // the search you left to read a result
  const [q, setQ] = useState(initial || back?.q || '');
  const [answer, setAnswer] = useState<Answer | null>(back && back.q === (initial || back.q) ? back.remote : null);
  const was = useRef(q);
  const [asking, setAsking] = useState(false);
  const turn = useRef(0);   // only the answer to the last question counts: an earlier one may come later
  const due = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); // Outlook is about to be asked
  const ref = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<string[]>(loadRecent);
  // The people to look for: the ones you write to, the latest first, then the ones who write to you.
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => { void c.people().then(setPeople, () => {}); }, [c]);
  const faces = useMemo(() => {
    const seen = new Set(s.accounts.map((a) => a.email.toLowerCase())), out: Person[] = [];
    for (const p of [...people, ...s.mail.filter((m) => m.kind === 'person').map((m) => ({ address: m.fromAddress, name: m.fromName }))]) {
      const name = fold(p.name.trim());
      if (out.length >= 10 || !name || name.includes('@') || seen.has(name) || seen.has(p.address.toLowerCase())) continue;
      seen.add(name); seen.add(p.address.toLowerCase()); out.push(p);
    }
    return out;
  }, [people, s.mail, s.accounts]);
  const put = (words: string) => { setQ(`${words} `); ref.current?.focus(); };
  // Back from a result, the results are where they were left.
  const scroller = useRef<HTMLDivElement>(null);
  const spotKey = `search|${q.trim().toLowerCase()}`;
  const spot = useRef(back && back.q === q ? spotOf(spotKey) : undefined);
  useLayoutEffect(() => { if (spot.current && scroller.current) scroller.current.scrollTop = spot.current.top; }, []);
  // What can be done to the results is what can be done in the inbox and in the folders: swipe, the can, select several, hold and drag to a folder.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set()); // results from Outlook that have been moved or deleted since they were listed
  const [moving, setMoving] = useState(false);
  const carried = useRef<Mail[]>([]);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => { void c.loadFolders(); }, [c]); // the results say which folder they are in
  useEffect(() => {
    if (was.current !== q) { was.current = q; setGone(new Set()); setSelecting(false); setPicked(new Set()); }
  }, [q]);
  const term = q.trim();
  const words = outlookQuery(term);
  const can = words.plain.length > 1 || (!words.plain && !!words.query); // one letter, or only is:unread, is nothing Outlook can look for
  const ask = async (top?: number) => {
    clearTimeout(due.current); due.current = undefined;
    const mine = ++turn.current;
    setAsking(true);
    const r = await c.searchRemote(term, top).catch((): Found => ({ mail: [], failed: s.accounts.map((a) => a.label), more: false, top: top ?? 25, at: 0 }));
    if (turn.current === mine) { setAnswer({ ...r, q: term }); setAsking(false); }
  };
  useEffect(() => {
    setAsking(false);
    if (can && s.online && answer?.q !== term) due.current = setTimeout(() => void ask(), ASK_AFTER_MS);
    return () => { clearTimeout(due.current); due.current = undefined; turn.current++; };
  }, [term, s.online]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = answer?.q === term;
  const looking = asking || (can && s.online && !current);
  // While more is typed, what was found for the shorter word stays until the new answer is there, so the list does not blink.
  const showing = answer && (current || (looking && term.startsWith(answer.q))) ? answer : null;
  useEffect(() => { keepSearch(q, current ? answer : null); }, [q, answer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = () => touchSearch(); const v = () => { if (document.visibilityState === 'hidden') t(); }; document.addEventListener('visibilitychange', v); return () => { document.removeEventListener('visibilitychange', v); t(); }; }, []);
  const local = term ? c.searchLocal(q).filter((m) => !gone.has(m.key)) : [];
  // What Outlook found, as it is now (read, flagged), without what has been moved or deleted since.
  const inbox = new Map(s.mail.map((m) => [m.key, m])), here = new Set(local.map((m) => m.key));
  const older = (showing?.mail ?? []).flatMap((m) => {
    if (gone.has(m.key) || here.has(m.key)) return [];
    const live = inbox.get(m.key);
    if (live) return [live];
    return m.folder === 'inbox' || c.movedSince(m.key, showing!.at) ? [] : [c.remoteMail(m.account, m.id) ?? m];
  });
  // Once a move has been made, the lists above know; and that it is back, after Undo.
  useEffect(() => { setGone((p) => { const n = new Set([...p].filter((k) => !c.movedSince(k, showing?.at ?? 0))); return n.size === p.size ? p : n; }); }, [s, gone]); // eslint-disable-line react-hooks/exhaustive-deps
  const hide = (rows: Mail[]) => setGone((p) => new Set([...p, ...rows.map((m) => m.key)]));
  const cr = useCarry(s, () => { hide(carried.current); exit(); });
  const kindOf = (m: Mail): FolderKind => m.fk ?? c.folderOf(m)?.kind ?? 'inbox';
  const leave = (rows: Mail[], then: () => void) => {
    setLeaving((p) => new Set([...p, ...rows.map((m) => m.key)]));
    setTimeout(() => { then(); hide(rows); setLeaving((p) => { const n = new Set(p); rows.forEach((m) => n.delete(m.key)); return n; }); }, 200);
  };
  const exit = () => { setSelecting(false); setPicked(new Set()); };
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const everything = [...local, ...older];
  const chosen = everything.filter((m) => picked.has(m.key));
  const kinds = new Set(chosen.map(kindOf));
  const onlyKind = kinds.size === 1 ? [...kinds][0] : null;
  const primary = kinds.has('drafts') ? null : onlyKind ? placeActions(onlyKind).primary : ARCHIVE_WAY;
  // A message from Outlook that is not in the inbox says where it is; a draft opens in the editor, anything else in the reader.
  const placeOf = (m: Mail): string | undefined => { const f = c.folderOf(m); const k = m.fk ?? f?.kind; return !k || k === 'inbox' ? undefined : k === 'other' ? f?.name : FOLDER_NAME[k]; };
  const result = (m: Mail, place?: string) => {
    const kind = kindOf(m);
    const pa = placeActions(kind);
    const w = pa.swipe;
    const act = (way: typeof DELETE_WAY) => leave([m], () => void moveWay(c, [m], way));
    const carry = () => { const rows = selecting ? (picked.has(m.key) ? chosen : [...chosen, m]) : [m]; return { items: rows, rows: rows.length }; };
    const drag = kind === 'drafts' ? undefined : carry;
    return (
      <SwipeRow key={m.key} leaving={leaving.has(m.key)} disabled={selecting || cr.active} picking={selecting && !cr.active} onTrash={pa.canDelete ? () => act(DELETE_WAY) : undefined} drag={drag}
        onLift={drag ? () => { const d = carry(); carried.current = d.items; cr.begin(d.items, d.rows); } : undefined} onLiftMove={cr.move} onLiftEnd={cr.end} onDragged={() => { hide(carry().items); exit(); }}
        rightLabel={w.right.label} leftLabel={w.left.label} rightIcon={w.right.icon} leftIcon={w.left.icon} onRight={() => act(w.right)} onLeft={() => act(w.left)}>
        <Row m={m} s={s} selecting={selecting} selected={picked.has(m.key)} place={place} onOpen={() => { setRecent(rememberSearch(q)); openedFromSearch(true); openMail(m); }} onToggle={() => toggle(m.key)} />
      </SwipeRow>
    );
  };
  const failed = current ? answer.failed : [];
  const none = failed.length > 0 && failed.length === s.accounts.length;

  return (
    <div className="pg">
      <div className="nav seek">
        {selecting ? (
          <>
            <h1 className="h1" aria-live="polite">{pickedTitle(chosen.length)}</h1><span className="sp" />
            <PickTools all={chosen.length === everything.length} onAll={() => setPicked(chosen.length === everything.length ? new Set() : new Set(everything.map((m) => m.key)))} onDone={exit} />
          </>
        ) : (
          <>
            <div className="find">
              <Icon n="search" />
              <input ref={ref} aria-label="Search mail" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && term) { setRecent(rememberSearch(q)); ref.current?.blur(); if (due.current !== undefined) void ask(); } }} placeholder="Search mail" enterKeyHint="search" autoCapitalize="none" autoCorrect="off" />
              {q && <button className="btn plain" aria-label="Clear" onClick={() => { setQ(''); ref.current?.focus(); }}><Icon n="x" size={18} /></button>}
            </div>
            {everything.length > 0 && <button className="btn" aria-label="Select messages" onClick={() => { ref.current?.blur(); setSelecting(true); }}><Icon n="select" /></button>}
          </>
        )}
      </div>
      <div className="scroll" ref={scroller} onScroll={(e) => { if (q.trim()) keepSpot(spotKey, e.currentTarget.scrollTop); }}>
        {!q.trim() && (
          <>
            <div className="quick">{QUICK.map(([icon, label, words]) => <button key={words} onClick={() => put(words)}><Icon n={icon} size={20} />{label}</button>)}</div>
            {faces.length > 0 && (
              <>
                <div className="lbl">Mail from</div>
                <div className="faces" role="group" aria-label="Mail from somebody">
                  {faces.map((p) => { const name = displayName(p.name, p.address); return <button key={p.address} className="face" onClick={() => put(`from:"${name.replace(/"/g, '')}"`)}><span className="av" style={avatarHue(p.address, p.name)} aria-hidden="true">{initials(p.name, p.address)}</span><span className="face-n">{name}</span></button>; })}
                </div>
              </>
            )}
            {recent.length > 0 && (
              <>
                <div className="lbl lblrow">Recent<button className="link" onClick={() => setRecent(forgetSearches())}>Clear</button></div>
                <div className="card recent" role="list" aria-label="Recent searches">
                  {recent.map((r) => (
                    <div key={r} className="it recent-it" role="listitem">
                      <button className="recent-go" onClick={() => { setQ(r); ref.current?.focus(); }}><span className="ico"><Icon n="clock" /></span><span className="recent-q">{r}</span></button>
                      <button className="btn plain" aria-label={`Forget the search ${r}`} onClick={() => setRecent(forgetSearch(r))}><Icon n="x" size={18} /></button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="note">Every folder is searched, and the text inside the messages. To narrow it down, type for example <b>from:anna</b>, <b>subject:invoice</b> or <b>after:2026-10</b>.</p>
          </>
        )}
        {q.trim() && (
          <>
            {local.length > 0 && <><div className="sec">In your inbox</div><div className="card">{local.map((m) => result(m))}</div></>}
            {older.length > 0 && <><div className="sec">{local.length ? 'More from all your mail' : 'From all your mail'}</div><div className={`card${current ? '' : ' stale'}`} aria-busy={!current}>{older.map((m) => result(m, placeOf(m)))}</div></>}
            <div role="status">
              {looking ? <p className="finding"><i className="spin" />Searching all your mail…</p>
                : !s.online && can && !current ? <p className="finding"><Icon n="warn" size={18} /><span>No connection, so only your inbox was searched. The rest follows by itself.</span></p>
                  : failed.length > 0 && <p className="finding"><Icon n="warn" size={18} /><span>{none ? 'Outlook could not be asked just now, so only your inbox was searched.' : `Could not search ${failed.join(' and ')}.`}</span><button type="button" className="link" onClick={() => void ask(answer!.top)}>Try again</button></p>}
              {!looking && !local.length && !older.length && !none && (s.online || !can) && !answer?.more && <div className="empty"><EmptyIcon n="search" /><span className="big">No mail found</span>{can ? <>Nothing matches “{term}”.</> : 'Nothing in your inbox matches this.'}</div>}
            </div>
            {!looking && current && answer.more && <button className="more" onClick={() => void ask(Math.min(SEARCH_TOP_MAX, answer.top * 4))}>Show more</button>}
          </>
        )}
      </div>
      {selecting && !cr.active ? (
        <PickBar n={chosen.length}
          first={{ icon: 'eye', label: 'Mark read', short: 'Read', off: kinds.has('drafts'), onClick: () => { exit(); void c.markRead(chosen); } }}
          main={primary && { icon: primary.icon, label: primary.label, onClick: () => { const rows = onlyKind ? chosen : chosen.filter((m) => kindOf(m) !== 'archive'); exit(); leave(rows, () => void moveWay(c, rows, primary, rows.length)); } }}
          rest={[
            { icon: 'folder', label: 'Move to a folder', short: 'Move', off: kinds.has('drafts'), onClick: () => setMoving(true) },
            { icon: 'trash', label: 'Delete', off: kinds.has('deleted'), onClick: () => { exit(); leave(chosen, () => void c.trash(chosen, chosen.length)); } },
          ]} />
      ) : cr.active ? cr.strip : !pane && <Tabs at="search" s={s} />}
      {cr.sheet}
      {moving && chosen.length > 0 && <MoveSheet s={s} items={chosen} rows={chosen.length} onClose={() => setMoving(false)} onMoved={() => { setMoving(false); hide(chosen); exit(); }} />}
    </div>
  );
}

export function Later({ s, pane = false }: { s: State; pane?: boolean }) {
  const now = useNow();
  const later = replyLaterThreads(s, now);
  const open = (m: Mail) => go({ name: 'message', account: m.account, id: m.id });
  return (
    <div className="pg">
      <TabHead title="Later" s={s} pane={pane} every />
      <div className="scroll">
        <div className="sec">Reply later</div>
        {later.length ? <div className="card">{later.map((t) => <div key={t.key} className="sw-row"><Row m={t.latest} thread={t} s={s} selecting={false} selected={false} onOpen={() => open(t.latest)} onToggle={() => {}} /></div>)}</div> : <div className="empty"><EmptyIcon n="clock" /><span className="big">Nothing waiting for a reply</span>Flag a message (the flag in the reader, or Reply later in Triage) and it waits here until you have answered it.</div>}
      </div>
      {!pane && <Tabs at="later" s={s} />}
    </div>
  );
}
