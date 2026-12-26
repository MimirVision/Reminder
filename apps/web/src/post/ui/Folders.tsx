import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { keepSpot, spotOf } from './scrollMemory.ts';
import { folderKey, mailCounts, type Draft, type FolderTarget, type State } from '../core/controller.ts';
import { dayGroup } from '../core/format.ts';
import { DELETE_WAY, FOLDER_ICON, FOLDER_NAME, placeActions, STANDARD_KINDS, type Way } from '../core/folders.ts';
import type { Route } from '../core/route.ts';
import { mailKey, type FolderKind, type Mail } from '../core/types.ts';
import { Banner, EmptyIcon, Hint, Icon, Sheet } from './ui.tsx';
import { folderTitle, go, labelOf, openMail, resolveAccount, routeOfFolder, useC, useNow, useRoute } from './ctx.tsx';
import { Row, Skeleton, StatusBanners, SwipeRow } from './Inbox.tsx';
import { MoveSheet, moveWay } from './Move.tsx';
import { NewFolderSheet } from './NewFolder.tsx';
import { DropButton, useCarry } from './Carry.tsx';
import { Tabs } from './Tabs.tsx';

// The Folders tab (what Outlook has besides the inbox), the list of one folder, and the folders in the sidebar of the computer layout.

/** What a folder shows next to its name: unread mail in the inbox and in Junk, how many drafts there are, nothing for the rest (unread mail that was archived or deleted is not news). */
const COUNTED: readonly FolderKind[] = ['inbox', 'drafts', 'junk', 'other'];

function countOf(s: State, kind: FolderKind, account: string | null, now: number): number {
  if (!COUNTED.includes(kind)) return 0;
  if (kind === 'inbox') return mailCounts({ mail: s.mail, accountFilter: account, settings: s.settings }, now).unread;
  return s.folders.filter((f) => f.kind === kind && (!account || f.account === account)).reduce((n, f) => n + (kind === 'drafts' ? f.total : f.unread), 0);
}

/** Pulling the list down reads it again, like the inbox. */
function usePull(onPull: () => void) {
  const [pull, setPull] = useState(0);
  const start = useRef<number | null>(null);
  const bind = {
    onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => { start.current = e.currentTarget.scrollTop <= 0 ? e.touches[0].clientY : null; },
    onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => { if (start.current === null) return; const d = e.touches[0].clientY - start.current; setPull(d > 0 ? Math.min(90, d * 0.5) : 0); },
    onTouchEnd: () => { if (pull >= 44) onPull(); start.current = null; setPull(0); },
    onTouchCancel: () => { start.current = null; setPull(0); },
  };
  return { pull, bind };
}

const Pull = ({ pull }: { pull: number }) => <div className="pull" style={{ height: pull, opacity: Math.min(1, pull / 44) }} aria-hidden="true"><Icon n="refresh" size={20} className={pull >= 44 ? 'ready' : ''} /></div>;

function FolderRow({ icon, name, n, drafts, depth = 0, where, onClick }: { icon: string; name: string; n: number; drafts?: boolean; depth?: number; where?: string; onClick: () => void }) {
  const said = n > 0 ? `, ${n} ${drafts ? (n === 1 ? 'draft' : 'drafts') : 'unread'}` : '';
  return (
    <button type="button" className={`it fr${depth ? ' nested' : ''}`} style={{ '--d': depth } as React.CSSProperties} aria-label={`${name}${said}`} onClick={onClick}>
      <span className="ico"><Icon n={icon} /></span>
      <span className="rw">{name}{where && <small>{where}</small>}</span>
      <span className="v">{n > 0 && <b className={`cnt${drafts ? ' mu' : ''}`}>{n > 999 ? '999+' : n}</b>}<Icon n="chev" size={16} /></span>
    </button>
  );
}

/** The Folders tab: Inbox, Drafts, Sent, Archive, Junk and Deleted, then the folders of your own (in each mailbox, with the ones inside them nested). */
export function FoldersScreen({ s }: { s: State }) {
  const c = useC();
  const now = useNow();
  const { pull, bind } = usePull(() => void c.loadFolders({ force: true }));
  useEffect(() => { void c.loadFolders(); }, [c, s.accounts.length]);
  const many = s.accounts.length > 1;
  const scope = many ? s.accountFilter : null;
  const mailboxes = s.accounts.filter((a) => !a.needsSignIn && (!scope || a.email === scope));
  const mine = (email: string) => s.folders.filter((f) => f.account === email && f.kind === 'other');
  const [making, setMaking] = useState<{ account: string } | null>(null);
  const head = (title: string, email: string) => <div className="lbl lblrow"><span>{title}</span><button className="link" aria-label={`New folder in ${title}`} onClick={() => setMaking({ account: email })}><Icon n="plus" size={14} />New folder</button></div>;
  return (
    <div className="pg">
      <header className="hd">
        <div><h1 className="h1">Folders</h1>{many && <p className="sub" style={{ marginTop: 4 }}>{scope ? labelOf(s, scope) : 'All accounts'}</p>}</div>
        <div className="r"><button className="btn me" aria-label="Accounts and settings" onClick={() => go({ name: 'accounts' })}>{(s.accounts[0]?.label ?? 'P')[0].toUpperCase()}</button></div>
      </header>
      <StatusBanners s={s} />
      {s.foldersError && !s.foldersLoading && <Banner tone="bad" icon="warn" action={<button onClick={() => void c.loadFolders({ force: true })}>Try again</button>}>{s.foldersError}</Banner>}
      <Pull pull={pull} />
      <div className="scroll" {...bind}>
        <div className="card" style={{ marginTop: 10 }}>
          {STANDARD_KINDS.map((kind) => (
            <FolderRow key={kind} icon={FOLDER_ICON[kind]} name={FOLDER_NAME[kind]} n={countOf(s, kind, scope, now)} drafts={kind === 'drafts'}
              onClick={() => go(routeOfFolder({ kind, ...(scope ? { account: scope } : {}) }))} />
          ))}
        </div>
        {mailboxes.map((a) => {
          const own = mine(a.email);
          const title = many ? `${a.label} · your folders` : 'Your folders';
          if (!own.length) {
            if (s.foldersLoading) return <div key={a.email}><div className="lbl">{title}</div><p className="note" role="status">Reading your folders…</p></div>;
            if (s.foldersError) return null; // the banner above says so
            return <div key={a.email}>{head(title, a.email)}<p className="note">None yet. Make one here, or in Outlook, and it shows up in both.</p></div>;
          }
          return (
            <div key={a.email}>
              {head(title, a.email)}
              <div className="card">
                {own.map((f) => <FolderRow key={f.id} icon="folder" name={f.name} n={f.unread} depth={f.depth} where={f.depth === 0 && f.where ? `in ${f.where}` : undefined} onClick={() => go(routeOfFolder({ kind: 'other', account: a.email, id: f.id }))} />)}
              </div>
            </div>
          );
        })}
        <Hint short="Outlook keeps these folders; Post needs a connection to open one.">Outlook keeps these folders, so Post reads them when you open one and needs a connection to do it. Moving, archiving and deleting here work the same as in the inbox, with the same Undo.</Hint>
      </div>
      <Tabs at="folders" s={s} />
      <button className="fab" aria-label="New message" onClick={() => go({ name: 'compose', mode: 'new' })}><Icon n="edit" size={26} /></button>
      {making && <NewFolderSheet s={s} account={making.account} onClose={() => setMaking(null)} />}
    </div>
  );
}

const EMPTY: Record<FolderKind, [string, string]> = {
  inbox: ['Inbox zero', 'Nothing waiting.'],
  drafts: ['No drafts', 'A message you start and do not send waits here, and so does any draft from another app.'],
  sent: ['Nothing sent', 'Mail you send, from Post or any other app, is kept here.'],
  archive: ['Archive is empty', 'Mail you archive from the inbox is kept here.'],
  junk: ['No junk', 'Outlook puts mail it takes for junk here.'],
  deleted: ['Nothing deleted', 'Deleted mail waits here. Move it back to the inbox if you change your mind.'],
  other: ['Nothing here', 'This folder has no mail in it.'],
};

/** The message you were writing when you left it half done, which only this phone has: it is shown with the drafts so it is not forgotten. */
function unsentRoute(d: Draft): Route { return d.mode === 'new' ? { name: 'compose', mode: 'new' } : { name: 'compose', mode: d.mode, account: d.account, id: d.replyTo }; }

/** One folder: its messages from Outlook, newest first, a page at a time. In Sent and Drafts a row is about who the message went to. */
export function FolderList({ s, target, pane = false }: { s: State; target: FolderTarget; pane?: boolean }) {
  const c = useC();
  const route = useRoute();
  const now = useNow();
  const key = folderKey(target);
  const v = s.folder?.key === key ? s.folder : null; // the folder that was open before this one is not this one's list
  const title = folderTitle(s, target);
  const open = route.name === 'message' ? mailKey(resolveAccount(s, route.account), route.id) : route.name === 'compose' && route.mode === 'draft' && route.account && route.id ? mailKey(resolveAccount(s, route.account), route.id) : null;
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState(false);
  const [erase, setErase] = useState<'all' | 'picked' | null>(null);
  const [submaking, setSubmaking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const cr = useCarry(s, () => exit());
  const sentinel = useRef<HTMLDivElement>(null);
  // Back from a message, the list is where it was left (the folder's messages are kept while Post is open, so they are there to scroll to).
  const scroller = useRef<HTMLDivElement>(null);
  const spot = useRef(spotOf(`folder|${key}`));
  useLayoutEffect(() => { if (spot.current && scroller.current) scroller.current.scrollTop = spot.current.top; }, []);
  const sentSeen = useRef(s.sent);
  const { pull, bind } = usePull(() => void c.refreshFolder());

  useEffect(() => { void c.loadFolders(); void c.openFolder(target); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSelecting(false); setPicked(new Set()); setErase(null); setMoving(false); setDeleting(false); }, [key]); // another folder: nothing stays picked

  // Coming back to Post, or back online, shows what Outlook has now (a folder read a moment ago is not read again).
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void c.openFolder(target); };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('online', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('online', on); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Something has just gone out: a moment later Sent and Drafts have changed at Outlook.
  useEffect(() => {
    if (s.sent === sentSeen.current) return;
    sentSeen.current = s.sent;
    if (target.kind !== 'sent' && target.kind !== 'drafts') return;
    const t = setTimeout(() => { void c.refreshFolder(); }, 2500);
    return () => clearTimeout(t);
  }, [s.sent]); // eslint-disable-line react-hooks/exhaustive-deps

  // The next page is read when the end of the list comes near. Not after a page that could not be read (that would ask again, and again, as long as the
  // end of the list is on the screen): "Show more" and the banner's Retry are the way to try again.
  useEffect(() => {
    const el = sentinel.current; if (!el || !v?.more || v.error || v.partial.length) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) void c.moreInFolder(); }, { rootMargin: '400px' });
    io.observe(el); return () => io.disconnect();
  }, [v?.items.length, v?.more, v?.paging, v?.state, v?.error, v?.partial.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = v?.items ?? [];
  const groups: { name: string; items: Mail[] }[] = [];
  for (const m of items) { const g = dayGroup(m.received); const last = groups[groups.length - 1]; if (last?.name === g) last.items.push(m); else groups.push({ name: g, items: [m] }); }

  const many = s.accounts.length > 1;
  const info = target.kind === 'other' ? s.folders.find((f) => f.account === target.account && f.id === target.id) : undefined;
  const scope = target.kind === 'other' ? [many && target.account ? labelOf(s, target.account) : '', info?.where ?? ''].filter(Boolean).join(' · ') : target.account ? labelOf(s, target.account) : many ? 'All accounts' : '';
  const ago = v?.at ? Math.max(0, Math.round((now - v.at) / 60000)) : 0;
  const when = v?.state === 'loading' ? 'Updating…' : v?.at ? `Updated ${ago < 1 ? 'just now' : `${ago} min ago`}` : '';
  const sub = [scope, when].filter(Boolean).join(' · ');

  // A row shrinks away first, then the action runs, so the list closes up smoothly instead of jumping (as in the inbox).
  const act = (m: Mail, way: Way) => {
    setLeaving((p) => new Set([...p, m.key]));
    setTimeout(() => { void moveWay(c, [m], way); setLeaving((p) => { const n = new Set(p); n.delete(m.key); return n; }); }, 200);
  };

  // Picking several: the rows picked are the ones still on the list (a row that went away since is no longer picked).
  const chosen = items.filter((m) => picked.has(m.key));
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const exit = () => { setSelecting(false); setPicked(new Set()); };
  // What a row carries when it is lifted or dragged: itself, or, while picking, everything picked (and the row it is held on).
  // With a mouse: Ctrl/Cmd+click picks a row and Shift+click a stretch, without pressing Select first. Esc lets go of the choice.
  const lastPick = useRef<string | null>(null);
  const modClick = (e: React.MouseEvent) => {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey) || !(typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches)) return;
    const mk = (e.target as HTMLElement).closest('[data-mk]')?.getAttribute('data-mk');
    const m = mk ? items.find((x) => x.key === mk) : undefined;
    if (!m) return;
    e.preventDefault(); e.stopPropagation(); setSelecting(true);
    const from = lastPick.current ? items.findIndex((x) => x.key === lastPick.current) : -1, to = items.indexOf(m);
    if (e.shiftKey && from >= 0) setPicked((p) => { const n = new Set(p); for (let i = Math.min(from, to); i <= Math.max(from, to); i++) n.add(items[i].key); return n; });
    else toggle(m.key);
    lastPick.current = m.key;
  };
  useEffect(() => {
    if (!selecting) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.sheet')) exit(); };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [selecting]); // eslint-disable-line react-hooks/exhaustive-deps
  const carry = (m: Mail) => { const rows = selecting ? (picked.has(m.key) ? chosen : [...chosen, m]) : [m]; return { items: rows, rows: rows.length }; };
  const leave = (rows: Mail[], then: () => void) => {
    setLeaving((p) => new Set([...p, ...rows.map((m) => m.key)]));
    setTimeout(() => { then(); setLeaving((p) => { const n = new Set(p); rows.forEach((m) => n.delete(m.key)); return n; }); }, 200);
  };
  const place = placeActions(target.kind);
  // Deleted and Junk can be emptied: the number is what Outlook says the folder holds (the list only has the pages read so far).
  const emptiable = target.kind === 'junk' || target.kind === 'deleted';
  const infos = s.folders.filter((f) => f.kind === target.kind && (!target.account || f.account === target.account));
  const holds = infos.length ? infos.reduce((n, f) => n + f.total, 0) : null;
  const busy = !!s.erasing;

  // What was begun here and not sent: the new message, and every answer. (Edits to a draft that is at Outlook are not a message of their own: they come back when the draft is opened.)
  const sig = (s.settings.signature ?? '').trim();
  const begun = target.kind === 'drafts' ? [c.loadDraft(), ...c.answersKept()] : [];
  const unsent = begun.filter((d): d is Draft => !!d && d.mode !== 'draft' && (!target.account || d.account === target.account)
    && (d.mode !== 'new' ? !!d.body.trim() && d.body.trim() !== sig : !!(d.to.trim() || d.cc.trim() || d.subject.trim() || (d.body.trim() && d.body.trim() !== sig))));

  const failedNow = v?.state === 'failed';
  const noNet = v?.error === 'No connection.';

  return (
    <div className="pg">
      {!pane && <div className="nav"><button className="back" onClick={() => go({ name: 'folders' })} aria-label="Back to folders"><Icon n="back" />Folders</button></div>}
      <header className={`hd${pane ? '' : ' under'}`}>
        <div style={{ minWidth: 0 }}><h1 className="h1" style={{ overflowWrap: 'anywhere' }}>{title}</h1>{sub && <p className="sub" style={{ marginTop: 4 }}>{sub}</p>}</div>
        <div className="r">
          {items.length > 0 && <button className="btn" aria-label={selecting ? 'Done selecting' : 'Select messages'} onClick={() => (selecting ? exit() : setSelecting(true))}><Icon n={selecting ? 'x' : 'select'} /></button>}
          {target.kind === 'other' && info && <button className="btn" aria-label="New subfolder here" title="New subfolder here" onClick={() => setSubmaking(true)}><Icon n="plus" /></button>}
          {target.kind === 'other' && info && <button className="btn" aria-label="Delete this folder" title="Delete this folder" onClick={() => setDeleting(true)}><Icon n="trash" /></button>}
          <button className="btn" aria-label="Update now" onClick={() => void c.refreshFolder()}><Icon n="refresh" /></button>
        </div>
      </header>
      <StatusBanners s={s} />
      {v && v.error && !failedNow && <Banner tone="bad" icon="warn" action={<button onClick={() => void c.refreshFolder()}>Retry</button>}>{v.error} Showing what was read before.</Banner>}
      {v && v.partial.length > 0 && <Banner icon="warn" action={<button onClick={() => void c.refreshFolder()}>Retry</button>}>Could not read {v.partial.join(' and ')}. The rest is shown.</Banner>}
      <Pull pull={pull} />
      <div className="scroll" ref={scroller} onScroll={(e) => keepSpot(`folder|${key}`, e.currentTarget.scrollTop)} {...bind}>
        {emptiable && items.length > 0 && !selecting && (
          <div className="cleanbar">
            <span className="ico"><Icon n="trash" size={20} /></span>
            <div><b>{holds === null ? title : `${holds > 999 ? '999+' : holds} message${holds === 1 ? '' : 's'}`}</b><span>Delete it all for good</span></div>
            <button disabled={busy} aria-label={`Empty ${title}`} onClick={() => setErase('all')}>Empty</button>
          </div>
        )}
        {unsent.length > 0 && (
          <section>
            <div className="sec">On this phone</div>
            <div className="card">
              {unsent.map((d) => (
                <button key={`${d.mode}|${d.account}|${d.replyTo ?? ''}`} type="button" className="row" onClick={() => go(unsentRoute(d))} aria-label={`Unsent message: ${d.subject.trim() || 'no subject'}`}>
                  <div className="avw"><div className="av sq"><Icon n={d.mode === 'new' ? 'edit' : d.mode === 'forward' ? 'forward' : 'reply'} size={18} /></div></div>
                  <span className="rb">
                    <span className="r1"><span className="who">{d.subject.trim() || '(no subject)'}</span><span className="tg dr">Not in Outlook yet</span></span>
                    <span className="sj">{d.to.trim() ? `To: ${d.to.trim()}` : 'No recipient yet'}</span>
                    <span className="r1"><span className="pv">{d.body.replace(/\s+/g, ' ').trim()}</span></span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        {(!v || (v.state === 'loading' && !items.length)) && <Skeleton label={`Reading ${title}…`} />}
        {groups.map((g) => (
          <section key={g.name}>
            <div className="sec">{g.name}</div>
            <div className="card" onClickCapture={modClick} onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}>
              {g.items.map((m) => {
                const w = placeActions(m.fk ?? target.kind).swipe;
                return (
                  <SwipeRow key={m.key} leaving={leaving.has(m.key)} disabled={selecting || cr.active} picking={selecting && !cr.active} onDragged={() => { if (selecting) exit(); }} onTrash={placeActions(m.fk ?? target.kind).canDelete ? () => act(m, DELETE_WAY) : undefined} drag={target.kind === 'drafts' ? undefined : () => carry(m)} onLift={target.kind === 'drafts' ? undefined : () => { const d = carry(m); cr.begin(d.items, d.rows); }} onLiftMove={cr.move} onLiftEnd={cr.end} rightLabel={w.right.label} leftLabel={w.left.label} rightIcon={w.right.icon} leftIcon={w.left.icon} onRight={() => act(m, w.right)} onLeft={() => act(m, w.left)}>
                    <Row m={m} s={s} tag={false} selecting={selecting} selected={picked.has(m.key)} active={m.key === open} onToggle={() => toggle(m.key)} onOpen={() => openMail(m)} />
                  </SwipeRow>
                );
              })}
            </div>
          </section>
        ))}
        {v?.more && <div ref={sentinel}>{v.paging ? <p className="note" role="status" style={{ textAlign: 'center', margin: '16px 0' }}>Reading more…</p> : <button className="more" onClick={() => void c.moreInFolder()}>Show more</button>}</div>}
        {v && v.state === 'ready' && !items.length && !unsent.length && <div className="empty"><EmptyIcon n={FOLDER_ICON[target.kind] ?? 'folder'} /><span className="big">{EMPTY[target.kind][0]}</span>{EMPTY[target.kind][1]}</div>}
        {v && failedNow && (
          <div className="empty">
            <span className="big">{noNet ? 'No connection' : `Could not open ${title}`}</span>
            {noNet ? 'Folders are read from Outlook, so they need a connection.' : v.error}
            <div style={{ marginTop: 14 }}><button className="link" onClick={() => void c.refreshFolder()}>Try again</button></div>
          </div>
        )}
      </div>
      {selecting && !cr.active ? (
        <div className="bar sel" role="toolbar" aria-label="Actions for the selected messages">
          <button className="ib" aria-label="Select all" onClick={() => setPicked(new Set(items.map((m) => m.key)))}><Icon n="select" /></button>
          {place.primary
            ? <button className="go" disabled={!chosen.length || busy} onClick={() => { const rows = chosen; exit(); leave(rows, () => void moveWay(c, rows, place.primary!, rows.length)); }}><Icon n={place.primary.icon} />{place.primary.label} {chosen.length || ''}</button>
            : <span className="go-gap" />}
          {target.kind !== 'drafts' && <button className="ib" aria-label="Mark read" disabled={!chosen.length || busy} onClick={() => { const rows = chosen; exit(); void c.markRead(rows); }}><Icon n="eye" /></button>}
          {target.kind !== 'drafts' && <button className="ib" aria-label="Move to a folder" disabled={!chosen.length || busy} onClick={() => setMoving(true)}><Icon n="folder" /></button>}
          {place.canDelete
            ? <button className="ib" aria-label="Delete" disabled={!chosen.length || busy} onClick={() => { const rows = chosen; exit(); leave(rows, () => void c.trash(rows, rows.length)); }}><Icon n="trash" /></button>
            : <button className="ib bad" aria-label="Delete for good" disabled={!chosen.length || busy} onClick={() => setErase('picked')}><Icon n="trash" /></button>}
        </div>
      ) : cr.active ? cr.strip : (
        <>
          {!pane && <Tabs at="folders" s={s} />}
          {!pane && <button className="fab" aria-label="New message" onClick={() => go({ name: 'compose', mode: 'new' })}><Icon n="edit" size={26} /></button>}
        </>
      )}
      {cr.sheet}
      {submaking && info && <NewFolderSheet s={s} account={info.account} parent={info.depth <= 1 ? info.id : undefined} onClose={() => setSubmaking(false)} />}
      {deleting && info && (
        <DeleteFolderSheet
          name={info.name} total={info.total}
          inside={(() => { const i = s.folders.indexOf(info); let n = 0; for (let j = i + 1; j < s.folders.length && s.folders[j].account === info.account && s.folders[j].kind === 'other' && s.folders[j].depth > info.depth; j++) n++; return n; })()}
          onClose={() => setDeleting(false)}
          onGo={async () => { const r = await c.deleteFolder(info.account, info.id); if (r.ok) { setDeleting(false); if (!pane) go({ name: 'folders' }); else go({ name: 'inbox' }); } return r.ok ? '' : r.error; }}
        />
      )}
      {moving && chosen.length > 0 && <MoveSheet s={s} items={chosen} rows={chosen.length} onClose={() => setMoving(false)} onMoved={() => { setMoving(false); exit(); }} />}
      {erase && (
        <EraseSheet
          what={erase === 'all' ? { title, count: holds ?? items.length, exact: holds !== null, scope: target.account ? labelOf(s, target.account) : many ? 'all your mailboxes' : '' } : { title, count: chosen.length, exact: true, scope: '', picked: true }}
          onClose={() => setErase(null)}
          onGo={() => { setErase(null); if (erase === 'all') { exit(); void c.emptyFolder({ kind: target.kind as 'junk' | 'deleted', ...(target.account ? { account: target.account } : {}) }); } else { const rows = chosen; exit(); void c.eraseMail(rows); } }}
        />
      )}
    </div>
  );
}

/** The question before a folder of your own is deleted: it says what goes with it, and that the folder is deleted in Outlook itself. */
function DeleteFolderSheet({ name, total, inside, onClose, onGo }: { name: string; total: number; inside: number; onClose: () => void; onGo: () => Promise<string> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mail = `${total} message${total === 1 ? '' : 's'}`;
  return (
    <Sheet title={`Delete the folder “${name}”?`} onClose={onClose}>
      <p className="note" style={{ margin: '2px 8px 12px' }}>
        The folder is deleted in Outlook itself, so it goes from your other devices too. {total > 0 ? `The ${mail} in it go${total === 1 ? 'es' : ''} with it` : 'It is empty'}{inside > 0 ? `, and so do the ${inside} folder${inside === 1 ? '' : 's'} inside it` : ''}.
        {' '}Outlook puts it in Deleted Items first, where you can still find it there.
      </p>
      {error && <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="card">
        <button className="it danger" disabled={busy} onClick={async () => { setBusy(true); setError(''); const e = await onGo(); setBusy(false); if (e) setError(e); }}><span className="ico"><Icon n="trash" /></span>{busy ? 'Deleting…' : 'Delete folder'}</button>
        <button className="it" disabled={busy} onClick={onClose}><span className="ico"><Icon n="x" /></span>Keep it</button>
      </div>
    </Sheet>
  );
}

/**
 * The question before mail is deleted for good. It is the only change in Post that has no Undo, so it says what goes, from where, and that it cannot
 * be brought back; the red button names the number.
 */
function EraseSheet({ what, onClose, onGo }: { what: { title: string; count: number; exact: boolean; scope: string; picked?: boolean }; onClose: () => void; onGo: () => void }) {
  const n = what.count;
  const words = `${n} message${n === 1 ? '' : 's'}`;
  return (
    <Sheet title={what.picked ? 'Delete for good?' : `Empty ${what.title}?`} onClose={onClose}>
      <p className="note" style={{ margin: '2px 8px 12px' }}>
        {what.picked
          ? `${n === 1 ? 'This message is' : `These ${n} messages are`} deleted from Outlook itself, not moved anywhere.`
          : `Everything in ${what.title}${what.scope ? ` of ${what.scope}` : ''} is deleted from Outlook itself, not moved anywhere${what.exact ? `: ${words} in all, also the ones you have not scrolled to` : ''}.`}
        {' '}There is no Undo, and Post cannot bring {n === 1 && what.picked ? 'it' : 'them'} back. Keep Post open until it says it is done.
      </p>
      <div className="card">
        <button className="it danger" onClick={onGo}><span className="ico"><Icon n="trash" /></span>{what.picked || !what.exact ? `Delete ${what.picked ? words : 'everything'} for good` : `Delete ${words} for good`}</button>
        <button className="it" onClick={onClose}><span className="ico"><Icon n="x" /></span>Keep them</button>
      </div>
    </Sheet>
  );
}

/** The folders in the sidebar of the computer layout: Drafts, Sent, Archive, Junk and Deleted, then your own, nested. `active`: the key of the folder that is open. */
export function SidebarFolders({ s, active }: { s: State; active: string | null }) {
  const c = useC();
  const now = useNow();
  const [making, setMaking] = useState(false);
  useEffect(() => {
    void c.loadFolders();
    const on = () => { if (document.visibilityState === 'visible') void c.loadFolders(); };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('focus', on); };
  }, [c, s.accounts.length]);
  const many = s.accounts.length > 1;
  const scope = many ? s.accountFilter : null;
  const mailboxes = s.accounts.filter((a) => !a.needsSignIn && (!scope || a.email === scope));
  const item = (target: FolderTarget, icon: string, text: string, n: number, depth = 0, drafts = false) => {
    const k = folderKey(target);
    return (
      <DropButton key={k} s={s} dest={{ kind: target.kind, id: target.kind === 'other' ? target.id ?? '' : '', name: text, account: target.account }} className={`sb-it${active === k ? ' on' : ''}`} style={depth ? { paddingLeft: 12 + depth * 16 } : undefined} aria-current={active === k ? 'page' : undefined} title={text} onClick={() => go(routeOfFolder(target))}>
        <Icon n={icon} size={20} /><span className="sb-t">{text}</span>{n > 0 && <span className={`sb-n${drafts ? ' mu' : ''}`}>{n > 99 ? '99+' : n}</span>}
      </DropButton>
    );
  };
  return (
    <>
      <div className="sb-h sb-hrow"><span>Folders</span><button className="sb-plus" aria-label="New folder" title="New folder" onClick={() => setMaking(true)}><Icon n="plus" size={16} /></button></div>
      {making && <NewFolderSheet s={s} account={scope ?? undefined} onClose={() => setMaking(false)} />}
      <nav className="sb-nav" aria-label="Folders">
        {STANDARD_KINDS.filter((kind) => kind !== 'inbox').map((kind) => item({ kind, ...(scope ? { account: scope } : {}) }, FOLDER_ICON[kind], FOLDER_NAME[kind], countOf(s, kind, scope, now), 0, kind === 'drafts'))}
      </nav>
      {mailboxes.map((a) => {
        const own = s.folders.filter((f) => f.account === a.email && f.kind === 'other');
        if (!own.length) return null;
        return (
          <div key={a.email}>
            {many && <div className="sb-h sub">{a.label}</div>}
            <nav className="sb-nav" aria-label={many ? `${a.label} folders` : 'Your folders'}>
              {own.map((f) => item({ kind: 'other', account: a.email, id: f.id }, 'folder', f.name, f.unread, f.depth))}
            </nav>
          </div>
        );
      })}
    </>
  );
}
