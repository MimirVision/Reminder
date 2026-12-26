import { useEffect, useState } from 'react';
import type { State } from '../core/controller.ts';
import { LOCK_LABEL } from '../core/lock.ts';
import { LOCK_MINUTES } from '../core/settings.ts';
import { forgetLockKey, hasLockKey, lockSupported, setUpLock, unlockWithPhone } from './lock.ts';
import { loadStats, resetStats } from './stats.ts';
import { go, useC } from './ctx.tsx';
import { Hint, Icon, Pick, Switch } from './ui.tsx';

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

  return (
    <div className="pg">
      <div className="nav"><button className="back" onClick={() => go({ name: 'settings', page: '' })}><Icon n="back" />Settings</button></div>
      <div className="ttl"><h1 className="h1">Privacy and safety</h1></div>
      <div className="scroll">
        <div className="lbl">What a sender can learn</div>
        <div className="card">
          <div className="it"><span className="ico"><Icon n="eye" /></span>Block remote images<Switch on={s.settings.blockImages} onChange={(v) => set({ blockImages: v })} label="Block remote images" /></div>
          {s.settings.trustedImageSenders.length > 0 && <div className="it"><span className="ico"><Icon n="check" /></span><span className="rw">Always shown<small>from {things(s.settings.trustedImageSenders.length, 'sender')}</small></span><button type="button" className="link it-link" onClick={() => set({ trustedImageSenders: [] })}>Forget all</button></div>}
          <div className="it"><span className="ico"><Icon n="ban" /></span>Take tracking out of links<Switch on={s.settings.cleanLinks} onChange={(v) => set({ cleanLinks: v })} label="Take tracking out of links" /></div>
          <div className="it"><span className="ico"><Icon n="mail" /></span>Send read receipts<span className="v">Never</span></div>
          <div className="it"><span className="ico"><Icon n="edit" /></span>Add “Sent from Post”<span className="v">Never</span></div>
        </div>
        <Hint short="Pictures tell senders you opened a mail; links tell them what you clicked.">Pictures from the internet are how a sender sees that you opened a mail, and when. They stay blocked until you tap Show, and those that are only there to follow you are never loaded. Links often carry a code (utm_source, fbclid, mc_eid and the like) that says who you are; with this on, Post takes the codes out before you tap. A message that has a tracker says so.</Hint>

        <div className="lbl">Kept away so far</div>
        <div className="card">
          <div className="it stat"><span className="ico"><Icon n="check" /></span><span className="rw">{things(stats.trackers, 'tracker')} blocked<small>in {things(stats.messages, 'message')}{stats.links ? `, and tracking taken out of ${things(stats.links, 'link')}` : ''}</small></span></div>
          {(stats.trackers > 0 || stats.links > 0) && <button className="it" onClick={() => setStats(resetStats())}><span className="ico"><Icon n="refresh" /></span>Start counting again</button>}
        </div>

        <div className="lbl">Links and senders</div>
        <div className="card">
          <div className="it"><span className="ico"><Icon n="warn" /></span>Check links before opening<Switch on={s.settings.warnLinks} onChange={(v) => set({ warnLinks: v })} label="Check links before opening" /></div>
          {s.settings.fineSenders.length > 0 && <div className="it"><span className="ico"><Icon n="check" /></span><span className="rw">Never warned about<small>{things(s.settings.fineSenders.length, 'sender')} you said {s.settings.fineSenders.length === 1 ? 'is' : 'are'} fine</small></span><button type="button" className="link it-link" onClick={() => set({ fineSenders: [] })}>Forget all</button></div>}
        </div>
        <Hint short="A link that says one place and goes to another is stopped.">A link that says paypal.com and goes somewhere else, an address with a name before an @ (a trick to look like another site), a bare number address and look-alike letters are stopped with a question before they open. A message from a name that pretends to be a company or another address gets a warning at the top. Nothing is hidden or moved because of it.</Hint>

        <div className="lbl">Lock</div>
        <div className="card">
          {can === false
            ? <div className="it"><span className="ico"><Icon n="lock" /></span>Lock Post<span className="v">Not on this device</span></div>
            : <Pick icon="lock" label="Lock Post" value={lockOn ? String(after) : 'off'} options={[['off', 'Off'], ...LOCK_MINUTES.map((m): [string, string] => [String(m), LOCK_LABEL[m]])]} onChange={(v) => void chooseLock(v)} />}
          <div className="it"><span className="ico"><Icon n="eye" /></span>Hide Post when I leave it<Switch on={s.settings.coverScreen || lockOn} onChange={(v) => set({ coverScreen: v })} label="Hide Post when I leave it" /></div>
        </div>
        <Hint short={can === false ? 'This browser cannot ask for Face ID, Touch ID or the passcode.' : 'Face ID, Touch ID or the passcode opens Post again.'}>
          {can === false
            ? 'This browser cannot ask the phone for Face ID, Touch ID or the passcode, so the lock is not available here. On an iPhone, add Post to the Home Screen and open it from there.'
            : 'Locked, Post shows nothing until this phone says it is you (Face ID, Touch ID or the passcode). Hiding Post covers the screen the moment you leave it, so the app switcher shows no mail. This keeps people next to you out of your mail; it does not scramble what Post keeps on the phone.'}
        </Hint>
      </div>
    </div>
  );
}
