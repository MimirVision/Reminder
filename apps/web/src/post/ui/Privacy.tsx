import { useEffect, useState } from 'react';
import type { State } from '../core/controller.ts';
import { LOCK_LABEL } from '../core/lock.ts';
import { LOCK_MINUTES } from '../core/settings.ts';
import { forgetLockKey, hasLockKey, lockSupported, setUpLock, unlockWithPhone } from './lock.ts';
import { loadStats, resetStats } from './stats.ts';
import { go, useC } from './ctx.tsx';
import { Hint, Icon, Item, Page, Pick, Toggle } from './ui.tsx';

const things = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** Everything Post does to keep watchers and tricks away from your mail, in one place. */
export function Privacy({ s }: { s: State }) {
  const c = useC();
  const set = c.setSettings;
  const [stats, setStats] = useState(loadStats);
  const [can, setCan] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void lockSupported().then(setCan); }, []);
  const after = s.settings.lockAfter;
  const lockOn = after !== null && hasLockKey();

  const chooseLock = async (v: string) => {
    if (busy) return;
    if (v === 'off') {
      // Turning the lock off asks the phone first: someone holding an unlocked phone should not be able to remove it.
      if (lockOn) { const r = await unlockWithPhone(); if (!r.ok) { c.toast(r.message); return; } }
      forgetLockKey(); set({ lockAfter: null });
      return;
    }
    if (!lockOn) {
      setBusy(true);
      const r = await setUpLock();
      setBusy(false);
      if (!r.ok) { c.toast(`The lock was not turned on. ${r.message}`); return; }
    }
    set({ lockAfter: Number(v) });
  };

  const kept = stats.trackers ? `${things(stats.trackers, 'tracker')} blocked` : stats.links ? `Tracking taken out of ${things(stats.links, 'link')}` : 'Nothing yet';
  const keptIn = stats.trackers ? `In ${things(stats.messages, 'message')}${stats.links ? `, and tracking taken out of ${things(stats.links, 'link')}` : ''}` : stats.links ? 'Since you started counting' : 'Blocked trackers are counted here';
  return (
    <Page title="Privacy and safety" back="Settings" onBack={() => go({ name: 'settings', page: '' })}>
      <div className="lbl">What a sender can learn</div>
      <div className="card">
        <Toggle icon="eye" label="Block remote images" on={s.settings.blockImages} onChange={(v) => set({ blockImages: v })} />
        {s.settings.trustedImageSenders.length > 0 && <div className="it"><span className="ico"><Icon n="check" /></span><span className="rw">Always shown<small>from {things(s.settings.trustedImageSenders.length, 'sender')}</small></span><button type="button" className="link it-link" onClick={() => set({ trustedImageSenders: [] })}>Forget all</button></div>}
        <Toggle icon="ban" label="Take tracking out of links" on={s.settings.cleanLinks} onChange={(v) => set({ cleanLinks: v })} />
        <Item icon="mail" label="Send read receipts" value="Never" />
        <Item icon="edit" label="Add “Sent from Post”" value="Never" />
      </div>
      <Hint short="Pictures tell senders you opened a mail; links tell them what you clicked.">Pictures from the internet are how a sender sees that you opened a mail, and when. They stay blocked until you tap Show, and those that are only there to follow you are never loaded. Links often carry a code (utm_source, fbclid, mc_eid and the like) that says who you are; with this on, Post takes the codes out before you tap. A message that has a tracker says so.</Hint>

      <div className="lbl">Kept away so far</div>
      <div className="card">
        <Item icon="shield" label={kept} sub={keptIn} />
        {(stats.trackers > 0 || stats.links > 0) && <Item icon="refresh" label="Start counting again" end={null} onClick={() => setStats(resetStats())} />}
      </div>

      <div className="lbl">Links and senders</div>
      <div className="card">
        <Toggle icon="warn" label="Check links before opening" on={s.settings.warnLinks} onChange={(v) => set({ warnLinks: v })} />
        {s.settings.fineSenders.length > 0 && <div className="it"><span className="ico"><Icon n="check" /></span><span className="rw">Never warned about<small>{things(s.settings.fineSenders.length, 'sender')} you said {s.settings.fineSenders.length === 1 ? 'is' : 'are'} fine</small></span><button type="button" className="link it-link" onClick={() => set({ fineSenders: [] })}>Forget all</button></div>}
      </div>
      <Hint short="A link that says one place and goes to another is stopped.">A link that says paypal.com and goes somewhere else, an address with a name before an @ (a trick to look like another site), a bare number address and look-alike letters are stopped with a question before they open. A message from a name that pretends to be a company or another address gets a warning at the top. Nothing is hidden or moved because of it.</Hint>

      <div className="lbl">Lock</div>
      <div className="card">
        {can === false
          ? <Item icon="lock" label="Lock Post" value="Not on this device" />
          : <Pick icon="lock" label="Lock Post" value={lockOn ? String(after) : 'off'} options={[['off', 'Off'], ...LOCK_MINUTES.map((m): [string, string] => [String(m), LOCK_LABEL[m]])]} onChange={(v) => void chooseLock(v)} />}
        <Toggle icon="cards" label="Hide Post when I leave it" on={s.settings.coverScreen || lockOn} onChange={(v) => set({ coverScreen: v })} />
      </div>
      <Hint short={can === false ? 'This browser cannot ask for Face ID, Touch ID or the passcode.' : 'Face ID, Touch ID or the passcode opens Post again.'}>
        {can === false
          ? 'This browser cannot ask for Face ID, Touch ID or a passcode, so the lock is not available here. On an iPhone, add Post to the Home Screen and open it from there.'
          : 'Locked, Post shows nothing until this device says it is you (Face ID, Touch ID or the passcode). Hiding Post covers the screen the moment you leave it, so the app switcher shows no mail. This keeps people next to you out of your mail; it does not scramble what Post keeps on the phone.'}
      </Hint>
    </Page>
  );
}
