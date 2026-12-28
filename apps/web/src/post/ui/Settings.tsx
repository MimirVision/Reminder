import { isoDate } from '../../lib/when';
import { useRef, useState, type RefObject } from 'react';
import { mailCounts, type State } from '../core/controller.ts';
import { ACCENTS, ACCOUNT_COLOURS, LOOKS, TEXT_SCALE, TEXT_SIZES, accountColour, lookChange, type Settings as Cfg } from '../core/settings.ts';
import { sortingReport } from '../core/report.ts';
import type { Route } from '../core/route.ts';
import { asKind, KINDS, KIND_TAB, type Kind } from '../core/types.ts';
import { Hint, Icon, Item, KIND_ICON, Page, Pick, Seg, Toggle } from './ui.tsx';
import { go, useC, useDark, useNow, useWide } from './ctx.tsx';
import { Alerts, Hours } from './Alerts.tsx';
import { Health, dotOf, useHealthLine } from './Health.tsx';
import { Gone } from './Gone.tsx';
import { Privacy } from './Privacy.tsx';
import { Snippets } from './Snippets.tsx';
import { installPost, useInstall } from '../install.ts';
import { Subscriptions, useSubscriptionsLine } from './Subscriptions.tsx';

declare const __BUILD__: string;

const SWIPE: [Cfg['swipeRight'], string][] = [['archive', 'Archive'], ['read', 'Mark read'], ['flag', 'Flag'], ['delete', 'Delete']];
const SWIPE_L: [Cfg['swipeLeft'], string][] = [['flag', 'Flag'], ['delete', 'Delete'], ['read', 'Mark read']];
const SWIPE_ICON: Record<Cfg['swipeRight'] | Cfg['swipeLeft'], string> = { archive: 'archive', read: 'eye', flag: 'flag', delete: 'trash' };

const toSettings = { back: 'Settings', onBack: () => go({ name: 'settings', page: '' }) };

/** Which settings page an address means. The phone layout and the computer layout both ask here, so a new page only needs adding once. */
export function SettingsPage({ s, page, account }: { s: State; page: string; account?: string }) {
  const at = useRef(0); // how far down the first page was: coming back from one of its pages is coming back to the same row
  switch (page) {
    case 'alerts': return <Alerts s={s} />;
    case 'hours': return <Hours s={s} email={account ?? ''} />;
    case 'appearance': return <Appearance s={s} />;
    case 'sorting': return <Sorting s={s} />;
    case 'subscriptions': return <Subscriptions s={s} />;
    case 'gone': return <Gone s={s} />;
    case 'health': return <Health s={s} />;
    case 'privacy': return <Privacy s={s} />;
    case 'snippets': return <Snippets s={s} />;
    default: return <Settings s={s} at={at} />;
  }
}

export function Settings({ s, at }: { s: State; at?: RefObject<number> }) {
  const c = useC();
  const set = c.setSettings;
  const a = ACCENTS.find((x) => x.id === s.settings.accent) ?? ACCENTS[0];
  const health = useHealthLine(s);
  const subsLine = useSubscriptionsLine(s);
  const wide = useWide();
  const to = (page: Extract<Route, { name: 'settings' }>['page']) => () => go({ name: 'settings', page });
  // On a computer the sections stand beside the page, and the one that is being looked at is marked.
  const sections: [string, string, string][] = [['alerts', 'bell', 'Alerts'], ['sorting', 'sliders', 'Sorting'], ['conversations', 'reply', 'Conversations'], ['privacy', 'shield', 'Privacy'], ['writing', 'edit', 'Writing'], ['appearance', 'drop', 'Appearance'], ['device', 'pulse', 'This computer']];
  const [here, setHere] = useState(sections[0][0]);
  const held = useRef(0); // after a click the choice stands while the page moves there, also for the last ones, which can never reach the top
  const jump = (id: string) => () => {
    setHere(id); held.current = Date.now() + 900;
    document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  const follow = (el: HTMLElement) => {
    if (!wide || Date.now() < held.current) return;
    const line = el.getBoundingClientRect().top + el.clientHeight * 0.35;
    const passed = sections.filter(([id]) => (document.getElementById(`set-${id}`)?.getBoundingClientRect().top ?? Infinity) < line);
    setHere(el.scrollTop + el.clientHeight >= el.scrollHeight - 4 ? sections[sections.length - 1][0] : (passed[passed.length - 1] ?? sections[0])[0]);
  };
  const aside = wide && <nav className="set-nav" aria-label="Settings sections">{sections.map(([id, icon, text]) => <button key={id} type="button" className="set-link" aria-current={here === id || undefined} onClick={jump(id)}><Icon n={icon} size={18} />{text}</button>)}</nav>;
  return (
    <Page title="Settings" back="Inbox" onBack={() => go({ name: 'inbox' })} aside={aside || undefined} keep={at} onScrolled={follow}>
      <div className="lbl" id="set-alerts">Alerts</div>
      <div className="card">
        <Item icon="bell" label="Icon number & alerts" value={<><i className={`ok-dot${s.alertsOn ? '' : ' bad-dot'}`} />{s.alertsOn ? 'On' : 'Off'}</>} onClick={to('alerts')} />
      </div>
      <div className="lbl" id="set-sorting">Sorting</div>
      <div className="card">
        <Item icon="sliders" label="Tabs and rules" value={sortingLine(s)} onClick={to('sorting')} />
        <Item icon="mail" label="Subscriptions" value={subsLine} onClick={to('subscriptions')} />
      </div>
      <div className="lbl" id="set-conversations">Conversations</div>
      <div className="card">
        <Toggle icon="reply" label="Group replies together" on={s.settings.threads} onChange={(v) => set({ threads: v })} />
        <Toggle icon="cards" label="One row per sender" on={s.settings.digest} onChange={(v) => set({ digest: v })} />
      </div>
      <Hint short="Replies are grouped into one row; one company's mail can share a row.">Messages that answer each other are one row in the list, and one conversation when you open it, with your own replies in it. In Transactions, Updates and Promotions all of one sender's mail is one row too: tap it to see the conversations, swipe it to archive them all at once. Nothing is hidden: every message is still there.</Hint>
      {!wide && (
        <>
          <div className="lbl">Swipe</div>
          <div className="card">
            <Pick icon={SWIPE_ICON[s.settings.swipeRight]} label="Swipe right" value={s.settings.swipeRight} options={SWIPE} onChange={(v) => set({ swipeRight: v })} />
            <Pick icon={SWIPE_ICON[s.settings.swipeLeft]} label="Swipe left" value={s.settings.swipeLeft} options={SWIPE_L} onChange={(v) => set({ swipeLeft: v })} />
          </div>
        </>
      )}
      <div className="lbl" id="set-privacy">Privacy</div>
      <div className="card">
        <Toggle icon="eye" label="Block remote images" on={s.settings.blockImages} onChange={(v) => set({ blockImages: v })} />
        <Item icon="shield" label="Privacy and safety" value={s.settings.lockAfter !== null ? 'Locked' : s.settings.cleanLinks && s.settings.warnLinks ? 'Protected' : 'Some off'} onClick={to('privacy')} />
      </div>
      <Hint short={s.settings.blockImages ? 'Senders cannot see that you opened a mail, unless you show its pictures.' : 'With this off, senders can see when you open their mail.'}>Remote images are how senders see that you opened a mail. They stay blocked until you tap Show, and hidden trackers are never loaded. Tracking in links, suspicious links and senders, and the screen lock are on the next page.</Hint>
      <div className="lbl" id="set-writing">Writing</div>
      <div className="card">
        <Item icon="bolt" label="Quick replies" value={s.settings.snippets.length || 'None'} onClick={to('snippets')} />
        <Toggle icon="archive" label="Archive after replying" on={s.settings.sendArchive} onChange={(v) => set({ sendArchive: v })} />
        <Toggle icon="check" label="Check before sending" on={s.settings.sendChecks} onChange={(v) => set({ sendChecks: v })} />
        <Pick icon="undo" label="Undo send" value={String(s.settings.undoSend)} options={[['0', 'Off'], ['5', '5 seconds'], ['10', '10 seconds'], ['20', '20 seconds'], ['30', '30 seconds']]} onChange={(v) => set({ undoSend: Number(v) })} />
        <label className="it sig"><span className="ico"><Icon n="sign" /></span><span className="rw">Signature</span><textarea className="field" aria-label="Signature" rows={Math.min(8, Math.max(2, s.settings.signature.split('\n').length))} placeholder="None" value={s.settings.signature} onChange={(e) => set({ signature: e.target.value })} /></label>
      </div>
      <Hint short="Undo works only while Post is on screen.">Check before sending asks once when the text talks about an attachment and none is attached, when there is no subject, or when an address looks cut off or misspelt. Undo works while Post is on screen. If you leave Post, what is waiting is sent right away, so it never gets stuck on a phone that has put Post to sleep.</Hint>
      <div className="lbl" id="set-appearance">Appearance</div>
      <div className="card">
        <Pick icon="sparkle" label="Look" value={s.settings.look} options={LOOKS} onChange={(v) => set(lookChange(s.settings, v))} />
        <Item icon="drop" label="Accent colour" value={<><i className="swatch" />{a.name}</>} onClick={to('appearance')} />
        <Pick icon="moon" label="Theme" value={s.settings.theme} options={[['system', wide ? 'Match system' : 'Match phone'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(v) => set({ theme: v })} />
        <Pick icon="text" label="Text size" value={s.settings.textSize} options={TEXT_SIZES} onChange={(v) => set({ textSize: v })} />
        <Pick icon="rows" label="Row size" value={s.settings.rowSize} options={[['compact', 'Compact'], ['comfortable', 'Comfortable'], ['roomy', 'Roomy']]} onChange={(v) => set({ rowSize: v })} />
      </div>
      <div className="lbl" id="set-device">{wide ? 'This computer' : 'This phone'}</div>
      <div className="card">
        <Item icon="search" label="Where did my mail go?" value={s.left.length ? `${s.left.length} noted` : undefined} onClick={to('gone')} />
        <Item icon="pulse" label="Health" value={<><i className={dotOf(health.level)} />{health.text}</>} onClick={to('health')} />
        <InstallRow />
        <ForgetRow />
      </div>
      <p className="note">Version {typeof __BUILD__ === 'string' ? __BUILD__ : 'dev'}</p>
    </Page>
  );
}

function InstallRow() {
  const st = useInstall();
  if (st === 'none') return null;
  return st === 'done' ? <Item icon="check" label="Post is installed" sub="Open it from the Start menu or Dock" /> : <Item icon="download" label="Install Post as an app" sub="Its own window, like any other program" onClick={() => void installPost()} />;
}

function ForgetRow() {
  const c = useC();
  const [sure, setSure] = useState(false);
  if (!sure) return <Item icon="exit" danger label="Sign out on this device" end={null} onClick={() => setSure(true)} />;
  return (
    <div className="it ask">
      <p>Sign out of Post on this device? Your mail stays in Outlook.</p>
      <button className="link" onClick={() => setSure(false)}>Cancel</button>
      <button className="link bad" onClick={() => { c.forgetEverything(); go({ name: 'inbox' }); }}>Sign out</button>
    </div>
  );
}

/** How big the text of a mail is: five steps, each as big as it looks, and a line to try them on. */
function TextSizes({ value, onChange }: { value: Cfg['textSize']; onChange: (v: Cfg['textSize']) => void }) {
  return (
    <div className="panel">
      <div className="seg sizes" role="radiogroup" aria-label="Text size">
        {TEXT_SIZES.map(([v, name], i) => <button key={v} type="button" role="radio" aria-checked={value === v} aria-label={name} title={name} className={value === v ? 'on' : ''} style={{ fontSize: 13 + i * 2.5 }} onClick={() => onChange(v)}>A</button>)}
      </div>
      <p className="size-try" style={{ fontSize: 15 * TEXT_SCALE[value] }}>This is how a mail reads.</p>
    </div>
  );
}

export function Appearance({ s }: { s: State }) {
  const c = useC();
  const dark = useDark(s.settings.theme);
  const wide = useWide();
  const emails = s.accounts.map((a) => a.email);
  return (
    <Page title="Appearance" {...toSettings}>
      <div className="lbl">Look</div>
      <div className="panel"><Seg label="Look" value={s.settings.look} options={LOOKS} onChange={(v) => c.setSettings(lookChange(s.settings, v))} /></div>
      <Hint short="Refined is warm; Calm is plain, like the iPhone's own apps.">Refined is warm, with rounded cards. Calm is plain and quiet, close to the apps that come with the phone. The same mail, the same buttons: only how it looks changes.</Hint>
      <div className="lbl">Accent colour</div>
      <div className="card"><div className="accent-grid" role="radiogroup" aria-label="Accent colour">
        {ACCENTS.map((a) => <button key={a.id} role="radio" aria-checked={s.settings.accent === a.id} className={`accent${s.settings.accent === a.id ? ' on' : ''}`} onClick={() => c.setSettings({ accent: a.id })}><i style={{ background: dark ? a.dark : a.light }} />{a.name}</button>)}
      </div></div>
      <div className="lbl">Theme</div>
      <div className="panel"><Seg label="Theme" value={s.settings.theme} options={[['system', wide ? 'Match system' : 'Match phone'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(v) => c.setSettings({ theme: v })} /></div>
      <div className="card">
        <Toggle icon="mail" label="Show plain mail dark" on={s.settings.darkMail} onChange={(v) => c.setSettings({ darkMail: v })} />
        {!wide && <Toggle icon="moon" label="Pure black in dark mode" on={s.settings.pureBlack} onChange={(v) => c.setSettings({ pureBlack: v })} />}
      </div>
      <p className="note">In dark mode, mail that is mostly text is dark too. Newsletters and other designed mail keep their own colours.{wide ? '' : ' Pure black saves battery on iPhones with an OLED screen.'}</p>
      <div className="lbl">Text size</div>
      <TextSizes value={s.settings.textSize} onChange={(v) => c.setSettings({ textSize: v })} />
      <p className="note">For reading and writing mail. The rest of Post stays as it is.</p>
      <div className="lbl">Row size</div>
      <div className="panel"><Seg label="Row size" value={s.settings.rowSize} options={[['compact', 'Compact'], ['comfortable', 'Comfortable'], ['roomy', 'Roomy']]} onChange={(v) => c.setSettings({ rowSize: v })} /></div>
      {s.accounts.length > 1 && (
        <>
          <div className="lbl">Account colours</div>
          <div className="card">{s.accounts.map((a) => {
            const cur = accountColour(a.email, emails, s.settings.accountColours);
            return (
              <div key={a.email} className="it tint">
                <span className="dotc" style={{ background: cur }}>{a.label[0]}</span><span className="rw">{a.label}<small>{a.email}</small></span>
                <span className="hues" role="radiogroup" aria-label={`Colour of ${a.label}`}>{ACCOUNT_COLOURS.map((col) => <button key={col} type="button" role="radio" aria-checked={cur === col} aria-label={COLOUR_NAME[col] ?? col} title={COLOUR_NAME[col]} style={{ color: col }} onClick={() => c.setSettings({ accountColours: { ...s.settings.accountColours, [a.email]: col } })} />)}</span>
              </div>
            );
          })}</div>
        </>
      )}
    </Page>
  );
}

const COLOUR_NAME: Record<string, string> = { '#1F5FBF': 'Blue', '#0B6B63': 'Teal', '#8A3FB8': 'Purple', '#C2305F': 'Rose', '#A35B00': 'Amber', '#3E4A5E': 'Slate' };

/** What the Settings row for sorting says: how many rules you made and how many senders are blocked. */
function sortingLine(s: State): string {
  const rules = Object.keys(s.overrides).filter((k) => !s.blocked.includes(k)).length;
  const parts = [rules ? `${rules} rule${rules > 1 ? 's' : ''}` : '', s.blocked.length ? `${s.blocked.length} blocked` : '', s.muted.length ? `${s.muted.length} muted` : ''].filter(Boolean);
  return (parts.length > 2 ? parts.slice(0, 2) : parts).join(', ') || 'Automatic';
}

/** How the inbox is sorted: the four tabs and what is in them, the rules you made by moving a sender, and a report for improving the rules. */
export function Sorting({ s }: { s: State }) {
  const c = useC();
  const now = useNow();
  // The sorting is about messages, so this page counts messages even when the list groups them into conversations.
  const counts = mailCounts({ mail: s.mail, accountFilter: null, settings: { ...s.settings, threads: false } }, now);
  const rules = Object.entries(s.overrides).filter(([key]) => !s.blocked.includes(key)).sort((a, b) => a[0].localeCompare(b[0])); // a blocked sender is listed under Blocked senders
  const [report, setReport] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const copy = async () => {
    const text = sortingReport(s.mail, s.overrides, isoDate(new Date()));
    setReport(text);
    try { await navigator.clipboard.writeText(text); setNote('Copied. Paste it where you report problems with the sorting.'); } catch { setNote('Press and hold the text below to copy it.'); }
  };
  const bare = (key: string) => (key.startsWith('@') ? key.slice(1) : key);
  const about = (key: string) => (key.startsWith('@') ? 'Everything from this company' : 'This sender only');
  return (
    <Page title="Sorting" {...toSettings}>
      <Hint short="Four tabs, sorted by sender, subject and bulk-mail marks. Nothing is hidden.">Post puts each message in one of four tabs, like iOS Mail. It looks at who sent it, what the subject says, and the hidden marks that bulk mail carries. Nothing is ever hidden: All shows everything, and a message it is unsure about stays in Primary.</Hint>
      <div className="lbl">In your inbox now</div>
      <div className="card">
        {KINDS.map((k) => <Item key={k} icon={KIND_ICON[k]} label={KIND_TAB[k]} value={`${counts.byKind[k].total}${counts.byKind[k].unread ? ` · ${counts.byKind[k].unread} unread` : ''}`} />)}
      </div>
      {counts.unsorted > 0 && <p className="note">{counts.unsorted} of {counts.total} are still first guesses. Post reads the hidden marks of the rest in the background.</p>}
      {s.serverSmart === false
        ? <p className="note">The icon number does not follow these tabs yet: your alert server still has the older code. See Settings, Alerts.</p>
        : <Hint short="The icon number follows these tabs too.">The icon number follows these tabs too: when Alerts is set to Primary, mail from a sender you moved out of Primary does not count (people on your VIP list always do).</Hint>}
      <div className="lbl">Your rules</div>
      {rules.length ? (
        <div className="card">
          {rules.map(([key, kind]) => (
            <div key={key} className="it rule">
              <span className="ico"><Icon n={KIND_ICON[kind]} /></span>
              <span className="rw">{bare(key)}<small>{about(key)}</small></span>
              <label className="rs">{KIND_TAB[kind]}<Icon n="updown" size={16} />
                <select aria-label={`Tab for ${key}`} value={kind} onChange={(e) => { const k = asKind(e.target.value); if (k) void c.moveSender(key.startsWith('@') ? `x${key}` : key, k as Kind, key.startsWith('@') ? 'company' : 'sender'); }}>
                  {KINDS.map((k) => <option key={k} value={k}>{KIND_TAB[k]}</option>)}
                </select>
              </label>
              <button className="btn plain" aria-label={`Remove the rule for ${key}`} onClick={() => void c.removeRule(key)}><Icon n="x" size={16} /></button>
            </div>
          ))}
        </div>
      ) : <p className="note">No rules yet. When a message is in the wrong tab, open it, tap More, then Sorted as, and choose the right one. That sender is right from then on.</p>}
      <div className="lbl">Blocked senders</div>
      {s.blocked.length ? (
        <>
          <div className="card">
            {s.blocked.map((key) => (
              <div key={key} className="it">
                <span className="ico"><Icon n="ban" /></span><span className="rw">{bare(key)}<small>{about(key)}</small></span>
                <button className="link it-link" aria-label={`Unblock ${bare(key)}`} onClick={() => void c.unblock(key)}>Unblock</button>
              </div>
            ))}
          </div>
          <Hint short="Blocked mail goes to Junk while Post is open.">Blocked mail is moved to Junk, never deleted, whenever Post is open. While Post is closed it waits in your Outlook inbox until the next time you open Post. Mail you bring back from Junk stays where you put it.</Hint>
        </>
      ) : <p className="note">Nobody is blocked. Open a message, tap More, then Block sender: their mail goes to Junk from then on.</p>}
      <div className="lbl">Muted conversations</div>
      {s.muted.length ? (
        <>
          <div className="card">
            {s.muted.map((x) => (
              <div key={x.key} className="it">
                <span className="ico"><Icon n="bellOff" /></span><span className="rw">{x.subject}<small>New replies are archived</small></span>
                <button className="link it-link" aria-label={`Unmute ${x.subject}`} onClick={() => void c.unmute(x.key)}>Unmute</button>
              </div>
            ))}
          </div>
          <Hint short="Muted mail goes to Archive while Post is open.">Mute works while Post is open. A reply that arrives while Post is closed may still give an alert and a number on the icon once; the next time you open Post it is archived. Muted mail is in Archive, never deleted. Mail you flag or bring back to the inbox stays.</Hint>
        </>
      ) : <p className="note">No muted conversations. Open a message, tap More, then Mute conversation: it and its later replies go to Archive.</p>}
      <div className="lbl">Clean up old promotions</div>
      <div className="card">
        <Pick icon="archive" label="Archive by itself" value={String(s.settings.autoClean)} options={[['0', 'Off'], ['3', 'After 3 days'], ['7', 'After 7 days'], ['14', 'After 14 days'], ['30', 'After 30 days']]} onChange={(v) => c.setSettings({ autoClean: Number(v) })} />
      </div>
      <Hint short="Old promotions are archived while Post is open, with an Undo.">Promotions older than this are archived while Post is open, with an Undo. Mail you flagged, mail Post has only guessed a tab for, and mail you brought back are left alone. Archived mail is still in Outlook, in Archive.</Hint>
      <div className="lbl">Help improve the sorting</div>
      <div className="card"><Item icon="copy" label="Copy sorting report" end={null} onClick={() => void copy()} /></div>
      <p className="note">A summary of how your inbox was sorted: companies and counts only, never subjects, names or addresses.</p>
      {note && <p className="note said" role="status">{note}</p>}
      {report && <textarea className="field code-box" readOnly aria-label="Sorting report" rows={10} value={report} onFocus={(e) => e.currentTarget.select()} />}
    </Page>
  );
}
