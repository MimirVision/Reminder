import { isMine } from './threads.ts';
import type { Mail, MailBody } from './types.ts';

// Who an answer goes to. Outlook makes the answer and puts people on it itself; the To and Cc fields have to say who they are, and when somebody is taken out
// of a field the answer must not go to them. Pure, so it is tested in Node.

export interface GoesTo { to: string[]; cc: string[] }

/**
 * The people an answer goes to when nobody changes anything, in small letters: whoever wrote the message (or the address they want answers at), and for
 * "Reply all" everyone else who got it. Answering something you wrote yourself goes to the ones you wrote it to. `body` is null until the message has been read.
 */
export function answerGoesTo(kind: 'reply' | 'replyAll', m: Pick<Mail, 'account' | 'fromAddress'>, body: Pick<MailBody, 'to' | 'cc' | 'replyTo'> | null): GoesTo {
  const seen = new Set<string>();
  const fresh = (list: readonly { address: string }[] = []) => {
    const out: string[] = [];
    for (const x of list) { const a = x.address.trim().toLowerCase(); if (a && !seen.has(a)) { seen.add(a); out.push(a); } }
    return out;
  };
  const mine = isMine(m), me = m.account.toLowerCase();
  if (mine) {
    const to = fresh(body?.to).filter((a) => a !== me || body?.to.length === 1); // a note to yourself is answered to yourself
    seen.add(me);
    return { to, cc: kind === 'replyAll' ? fresh(body?.cc) : [] };
  }
  const to = fresh(body?.replyTo?.length ? body.replyTo : [{ address: m.fromAddress }]);
  if (kind === 'reply') return { to, cc: [] };
  seen.add(me); seen.add(m.fromAddress.trim().toLowerCase());
  return { to: [...to, ...fresh(body?.to)], cc: fresh(body?.cc) };
}

/**
 * What the outbox has to know so that an answer goes to exactly the people in its fields. `exact`: somebody Outlook would put on it was taken out (or moved
 * to another field), so the fields replace what Outlook puts there. Otherwise `adds` is who Outlook puts there by itself: only the rest has to be added.
 * `read` is false when the message has not been read, so that it is not known who else got it: a "Reply all" is then left to Outlook, with what was typed on top.
 */
export function answerPeople(kind: 'reply' | 'replyAll', m: Pick<Mail, 'account' | 'fromAddress'>, by: GoesTo, now: GoesTo, read: boolean): { exact?: true; adds?: string[] } {
  if (!read && kind === 'replyAll') return {};
  const gone = (was: string[], is: string[]) => was.some((a) => !is.includes(a));
  if (isMine(m) || gone(by.to, now.to) || gone(by.cc, now.cc)) return { exact: true }; // (Outlook answers your own message to yourself)
  return read ? { adds: [...by.to, ...by.cc] } : {};
}
