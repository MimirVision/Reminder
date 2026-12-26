import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { State } from '../core/controller.ts';
import { displayName, shortTime } from '../core/format.ts';
import { BLANK_PICTURE, inlineCids } from '../core/html.ts';
import type { LinkWarning } from '../core/links.ts';
import { TEXT_SCALE } from '../core/settings.ts';
import { isMine, looksLikeReply } from '../core/threads.ts';
import type { Mail, MailBody } from '../core/types.ts';
import { plainOnDark } from './darkmail.ts';
import { Frame, LinkSheet, openMailto, picturesSeen, readied, useGround } from './Frame.tsx';
import { Icon, overlay } from './ui.tsx';

/**
 * The message being answered or passed on, under what you write: what it says is there to look at while you answer, and it is what Outlook adds below
 * your text. Its pictures stay as they were where it was read: nothing is fetched from the internet here that was not allowed there.
 */
export function Original({ s, m, body, failed, forward }: { s: State; m: Mail; body: MailBody | null; failed: boolean; forward: boolean }) {
  const [ask, setAsk] = useState<{ href: string; w: LinkWarning } | null>(null);
  const ground = useGround(s);
  const foldQuotes = !forward && looksLikeReply(m.subject);
  const mail = useMemo(() => (body ? readied(body, { foldQuotes, cleanLinks: s.settings.cleanLinks }) : null), [body, foldQuotes, s.settings.cleanLinks]);
  const night = useMemo(() => (mail && ground && s.settings.darkMail ? plainOnDark(mail.html, ground) : null), [mail, ground, s.settings.darkMail]);
  const html = useMemo(() => (mail ? inlineCids(night ?? mail.html, picturesSeen.get(m.key)?.pics.cids ?? {}, BLANK_PICTURE) : ''), [mail, night, m.key]);
  const pictures = !s.settings.blockImages || s.settings.trustedImageSenders.includes(m.fromAddress.toLowerCase());
  const files = forward ? (body?.attachments ?? []).filter((a) => !a.inline) : [];
  return (
    <section className="orig" aria-label={forward ? 'The message you are forwarding' : 'The message you are answering'}>
      <div className="orig-h">
        <b>{m.subject || '(no subject)'}</b>
        <span>{isMine(m) ? 'You' : displayName(m.fromName, m.fromAddress)} · {shortTime(m.received)}</span>
        {files.length > 0 && <span className="orig-f"><Icon n="paperclip" size={14} />{files.length === 1 ? `${files[0].name} goes with it` : `${files.length} files go with it: ${files.map((f) => f.name).join(', ')}`}</span>}
      </div>
      {mail ? <Frame html={html} remote={pictures} ground={night ? ground : undefined} scale={TEXT_SCALE[s.settings.textSize]} quotes={foldQuotes} warn={s.settings.warnLinks} from={m.fromAddress} onMailto={openMailto} onLink={(href, w) => setAsk({ href, w })} />
        : <p className="note">{failed ? 'The message could not be shown here. It is still added below your text.' : 'Opening…'}</p>}
      {ask && createPortal(<LinkSheet ask={ask} onClose={() => setAsk(null)} />, overlay())}
    </section>
  );
}
