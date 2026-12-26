import type { SenderNote } from '../core/sender.ts';
import type { TrackerReport } from '../core/trackers.ts';
import { Icon, Sheet, Switch } from './ui.tsx';

/** "Mailchimp", "Mailchimp and HubSpot", "Mailchimp, HubSpot and 2 more". */
const names = (who: string[]) => (who.length > 3 ? `${who.slice(0, 2).join(', ')} and ${who.length - 2} more` : who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0] ?? '');
export const trackerCount = (n: number) => (n === 1 ? '1 tracker' : `${n} trackers`);

/**
 * What Post noticed about a message and what it kept away from it: a sender who may be pretending (with what to do about it), somebody new,
 * pictures, trackers and the codes taken out of links. The message itself only carries one slim line; the rest is here, for who wants to know.
 */
export function AboutMail({ address, notes, pictures, always, trackers, links, onAlways, onFine, onBlock, onClose }: {
  address: string; notes: SenderNote[];
  /** Whether the message has pictures from the internet, and whether they are on the screen now. */
  pictures: 'none' | 'held' | 'shown';
  /** The switch "Always show pictures from this sender"; null when there is nothing to choose (your own mail, or pictures are on for everyone). */
  always: boolean | null;
  trackers: TrackerReport; links: number;
  onAlways: (on: boolean) => void; onFine: () => void; onBlock?: () => void; onClose: () => void;
}) {
  const warnings = notes.filter((n) => n.level === 'warn');
  const first = notes.some((n) => n.id === 'first');
  return (
    <Sheet title="About this message" onClose={onClose}>
      {warnings.length > 0 && (
        <div className="card">
          {warnings.map((n) => <div key={n.id} className="it"><span className="ico warnico"><Icon n="warn" /></span><span className="rw">{n.text}<small>Do not open links, pay or give a code until you are sure who it is from.</small></span></div>)}
          {onBlock && <button className="it danger" onClick={onBlock}><span className="ico"><Icon n="ban" /></span>Block sender</button>}
          <button className="it" onClick={onFine}><span className="ico"><Icon n="check" /></span><span className="rw">This sender is fine<small>Post will not warn about {address} again</small></span></button>
        </div>
      )}
      {first && (
        <div className="card">
          <div className="it"><span className="ico"><Icon n="user" /></span><span className="rw">New sender<small>This is the first mail from {address}. Take care with links, files, and requests for money or codes until you know who it is.</small></span></div>
        </div>
      )}
      <div className="card">
        {pictures !== 'none' && (always === null
          ? <div className="it"><span className="ico"><Icon n="eye" /></span><span className="rw">{pictures === 'shown' ? 'Pictures are shown' : 'Pictures are waiting'}<small>{pictures === 'shown' ? 'You can block them for all mail under Settings, Privacy and safety' : 'They are loaded when you tap Show'}</small></span></div>
          : <div className="it"><span className="ico"><Icon n="eye" /></span><span className="rw">Always show pictures from this sender<small>Loading pictures tells a sender that you opened the mail</small></span><Switch on={always} onChange={onAlways} label="Always show pictures from this sender" /></div>)}
        {trackers.count > 0 && <div className="it"><span className="ico"><Icon n="shield" /></span><span className="rw">{trackerCount(trackers.count)} blocked<small>From {names(trackers.who)}. Invisible pictures that report when you open a mail. Post never loads them, also when you show the pictures.</small></span></div>}
        {links > 0 && <div className="it"><span className="ico"><Icon n="check" /></span><span className="rw">{links === 1 ? '1 link' : `${links.toLocaleString('en-GB')} links`} cleaned<small>The codes that say it was you who tapped are taken out. The links go to the same place.</small></span></div>}
      </div>
    </Sheet>
  );
}
