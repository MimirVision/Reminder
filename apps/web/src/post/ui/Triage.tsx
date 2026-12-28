import { useEffect, useRef, useState } from 'react';
import { replyLaterThreads, triageThreads, visibleThreads, type State } from '../core/controller.ts';
import { displayName, shortTime } from '../core/format.ts';
import { readText } from '../core/html.ts';
import { TEXT_SCALE } from '../core/settings.ts';
import { isAnswer, replyTarget, threadWho, type Thread } from '../core/threads.ts';
import { KIND_TAB } from '../core/types.ts';
import { isHorizontal, swipeResult } from '../../lib/swipe.ts';
import { Avatar, EmptyIcon, Icon } from './ui.tsx';
import { Skeleton } from './Inbox.tsx';
import { back, go, useBadge, useC } from './ctx.tsx';

/** How long the card takes to leave the screen before what was chosen is done and the next one is there. */
const LEAVES_MS = 180;

/** Triage mode: one conversation at a time (one message, when that is all there is), four honest choices, no list to scroll. The queue is fixed when you start so nothing reorders under your thumb. */
export function Triage({ s }: { s: State }) {
  const c = useC();
  const badgeOf = useBadge(s);
  const queue = useRef<string[] | null>(null);
  // Opened before the first read of the mailbox has finished (a link to #/triage on a phone that has no mail yet): wait for it, so the queue is not fixed as empty.
  const reading = !s.ready || (!s.mail.length && !s.sync.error && (s.sync.running || s.sync.at === null));
  if (!queue.current && !reading) queue.current = triageThreads(s, Date.now()).map((t) => t.key);
  const keys = queue.current ?? [];
  const [handled, setHandled] = useState<string[]>([]);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const st = useRef<{ x: number; y: number; t: number; id: number; live: boolean } | null>(null);
  const leaving = useRef(false);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const total = keys.length;
  // The conversations as they are now: one that has been read, flagged or has a new answer is still the same row.
  const byKey = new Map(visibleThreads({ mail: s.mail, view: 'all', unreadOnly: false, accountFilter: null, settings: s.settings }, Date.now()).map((t) => [t.key, t]));
  const items = keys.filter((k) => !handled.includes(k)).map((k) => byKey.get(k)).filter((t): t is Thread => !!t);
  const thread = items[0];
  const cur = thread?.latest;
  const next = items[1]?.latest;
  const index = Math.min(total, total - items.length + 1);
  const mark = (t: Thread) => setHandled((h) => [...h, t.key]);
  const laterCount = replyLaterThreads(s, Date.now()).length;

  // The words of this message, and of the next one so that they are there when its card is.
  useEffect(() => {
    for (const m of [cur, next]) {
      if (m && texts[m.key] === undefined) void c.openBody(m).then((b) => { const t = readText(b, isAnswer(m.subject)).slice(0, 12_000); setTexts((x) => ({ ...x, [m.key]: t })); }).catch(() => {});
    }
  }, [cur?.key, next?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const bar = (middle?: React.ReactNode, right?: React.ReactNode) => (
    <div className="nav"><button className="back" onClick={() => (thread ? back() : go({ name: 'inbox' }))}><Icon n="back" />Inbox</button>{middle}{right}</div>
  );
  if (!queue.current) return <div className="pg triage">{bar()}<div className="scroll"><Skeleton /></div></div>;
  if (!thread || !cur) {
    return (
      <div className="pg triage">
        {bar()}
        <div className="empty"><EmptyIcon n="check" /><span className="big">All caught up</span>{total ? `You went through ${total} ${s.settings.threads ? 'conversation' : 'message'}${total > 1 ? 's' : ''}.` : s.view === 'all' ? 'Nothing unread to go through.' : `Nothing unread in ${KIND_TAB[s.view]}.`}<button className="cta" onClick={() => go({ name: 'inbox' })}>Back to inbox</button></div>
      </div>
    );
  }
  /** The card goes off to one side, then what was chosen is done and the next card is there. */
  const off = (side: 1 | -1, act: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    setDx(side * 640);
    setTimeout(() => { act(); mark(thread); setDx(0); leaving.current = false; }, LEAVES_MS);
  };
  const archive = () => off(1, () => void c.archive(thread.items, 1));
  const read = () => off(-1, () => void c.markRead(thread.items, { quiet: true }));
  // Drag the card: right to archive, left to mark it read and move on. The buttons below do the same, for one thumb or for VoiceOver.
  const down = (e: React.PointerEvent) => { if (e.pointerType === 'mouse' || leaving.current) return; st.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, live: false }; };
  const move = (e: React.PointerEvent) => {
    const g = st.current; if (!g) return;
    const mx = e.clientX - g.x, my = e.clientY - g.y;
    if (!g.live && isHorizontal(mx, my)) { g.live = true; setDrag(true); (e.currentTarget as HTMLElement).setPointerCapture(g.id); }
    if (g.live) setDx(mx);
  };
  const end = (e: React.PointerEvent) => {
    const g = st.current; st.current = null;
    if (!g?.live) return;
    setDrag(false);
    const r = swipeResult(e.clientX - g.x, e.clientY - g.y, e.timeStamp - g.t, 110);
    if (r === 'done') archive(); else if (r === 'delete') read(); else setDx(0);
  };
  const stamp = Math.min(1, Math.abs(dx) / 90);
  return (
    <div className="pg triage">
      {bar(<span className="tcount">{index} <small>of {total}</small></span>, <button className="back" onClick={() => mark(thread)} disabled={!next}>Skip<Icon n="skip" /></button>)}
      <div className="prog" role="progressbar" aria-label="Progress through your inbox" aria-valuetext={`${index - 1} of ${total} done`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={index - 1}><i style={{ width: `${((index - 1) / Math.max(1, total)) * 100}%` }} /></div>
      <div className="stack">
        {next && <div className="tcard b1" aria-hidden="true" />}
        <article key={thread.key} className={`tcard top${drag ? ' held' : ''}`} aria-label={`Message ${index} of ${total}`} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} style={dx ? { transform: `translateX(${dx}px) rotate(${dx / 22}deg)` } : undefined}>
          <span className="tstamp r" style={{ opacity: dx > 0 ? stamp : 0 }}>Archive</span><span className="tstamp l" style={{ opacity: dx < 0 ? stamp : 0 }}>Read</span>
          <div className="tc-h">
            <Avatar m={cur} badge={badgeOf(cur.account)} />
            <div className="tc-w"><b>{thread.items.length > 1 ? threadWho(thread) : displayName(cur.fromName, cur.fromAddress)}</b><span>{cur.fromAddress}{thread.items.length > 1 && ` · ${thread.items.length} messages`}</span></div>
            <span className="tc-t">{cur.hasAttachments && <Icon n="paperclip" size={16} />}{shortTime(cur.received)}</span>
          </div>
          <h1 className="h2">{cur.subject || '(no subject)'}</h1>
          <div className="tc-b" tabIndex={0} role="group" aria-label="What it says" style={{ fontSize: Math.round(16 * TEXT_SCALE[s.settings.textSize]) }}>{texts[cur.key] || cur.preview}</div>
          <button className="link" onClick={() => go({ name: 'message', account: cur.account, id: cur.id })}>Open the whole message<Icon n="chev" size={16} /></button>
        </article>
      </div>
      <div className="nx">{next ? <>Next: <b>{displayName(next.fromName, next.fromAddress)}</b> · {next.subject}</> : 'This is the last one'}</div>
      <div className="grid">
        <button className="g pri" onClick={archive}><Icon n="archive" />Archive</button>
        <button className="g" onClick={read}><Icon n="eye" />Mark read</button>
        <button className="g" onClick={() => off(-1, () => void c.replyLater(thread.items))}><Icon n="clock" />Reply later{laterCount > 0 && <span className="b" aria-label={`${laterCount} waiting`}>{laterCount}</span>}</button>
        <button className="g" onClick={() => go({ name: 'compose', mode: 'reply', account: cur.account, id: (replyTarget(thread.items) ?? cur).id })}><Icon n="reply" />Reply now</button>
      </div>
    </div>
  );
}
