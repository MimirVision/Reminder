import { orgDomain } from './classify.ts';
import { imitated, isBrand, isTheirs, labelOf, written } from './brands.ts';
import { foreignLetters, readable } from './idn.ts';

// Links in a message: taking the tracking off them, and telling when a link is not going where it says. Pure, so it is tested in Node.

// What senders add to an address to know who clicked and from where. Only names that are used for nothing else: a link works the same without them.
const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igshid|li_fat_id|mc_eid|mc_cid|mkt_tok|_hsenc|_hsmi|__hstc|__hssc|__hsfp|hsctatracking|_ke|vero_id|vero_conv|oly_enc_id|oly_anon_id|elqtrack|elqtrackid|elqaid|elqat|pk_campaign|pk_kwd|pk_source|pk_medium|pk_content|mtm_[a-z_]+|ss_source|ss_campaign_id|ss_email_id|sc_campaign|s_cid|rb_clickid|wickedid|zanpid|epik|_openstat|trkcampaign|trkinfo|trk|mbid|ck_subscriber_id)$/i;

/** The address without the tracking in it, and how many pieces were taken out. Anything that is not an http(s) address, or has none to take out, comes back as it was. */
export function cleanLink(href: string): { href: string; removed: number } {
  const m = /^(https?:\/\/[^?#]*)(?:\?([^#]*))?(#.*)?$/i.exec(href);
  if (!m || !m[2]) return { href, removed: 0 };
  const parts = m[2].split('&');
  const keep = parts.filter((p) => { const key = p.split('=')[0]; let k = key; try { k = decodeURIComponent(key); } catch { /* as written */ } return !TRACKING.test(k.trim()); });
  const removed = parts.length - keep.length;
  if (!removed) return { href, removed: 0 };
  return { href: `${m[1]}${keep.length ? `?${keep.join('&')}` : ''}${m[3] ?? ''}`, removed };
}

/** Every address in the message's links, cleaned. Only `href` of a link is touched, and only up to a reasonable length. `removed` is how many pieces were taken out, `links` how many links had any. */
export function cleanLinks(html: string): { html: string; removed: number; links: number } {
  let removed = 0, links = 0;
  const out = html.replace(/(<a\b[^>]{0,1500}?\bhref\s*=\s*)(["'])(https?:\/\/[^"']{1,2000})\2/gi, (all, pre: string, q: string, url: string) => {
    const c = cleanLink(url.replace(/&amp;/g, '&'));
    if (!c.removed) return all;
    removed += c.removed;
    links++;
    return `${pre}${q}${c.href.replace(/&/g, '&amp;')}${q}`;
  });
  return { html: out, removed, links };
}

// ---- links that are not what they say ---------------------------------------------------------------------------------------------------

export interface LinkWarning { kind: 'mismatch' | 'ip' | 'userinfo' | 'lookalike'; /** What the link says it is (mismatch only). */ shown?: string; /** The place it really goes. */ host: string; message: string }

function hostOf(href: string): { host: string; userinfo: boolean } | null {
  const m = /^https?:\/\/([^/?#]*)/i.exec(href);
  if (!m) return null;
  const auth = m[1];
  const at = auth.lastIndexOf('@');
  const host = (at >= 0 ? auth.slice(at + 1) : auth).replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return host ? { host, userinfo: at >= 0 } : null;
}

const DOMAINISH = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]|$)/i;

const decoded = (v: string): string => { try { return decodeURIComponent(v); } catch { return ''; } };
const param = (query: string, name: string): string => decoded(new RegExp(`(?:^|&)${name}=([^&]*)`, 'i').exec(query)?.[1] ?? '');

/**
 * The address behind a filter. Many companies have every link in their mail rewritten to go through a check first (Microsoft's Safe Links, Proofpoint,
 * Barracuda), and Google's own mail and searches do the same: the link then starts with the filter's address, and the real one is inside it. Null for any other link.
 */
export function behindFilter(href: string): string | null {
  const m = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(href.slice(0, 8000));
  if (!m) return null;
  const host = m[1].toLowerCase(), path = m[2], query = (m[3] ?? '').replace(/&amp;/g, '&');
  let to = '';
  if (/(^|\.)safelinks\.protection\.(outlook\.com|office365\.us|partner\.outlook\.cn)$/.test(host)) to = param(query, 'url');
  else if (host === 'linkprotect.cudasvc.com') to = param(query, 'a');
  else if (/^www\.google\.[a-z.]{2,6}$/.test(host) && path === '/url') to = param(query, 'q') || param(query, 'url');
  else if (/(^|\.)urldefense(\.proofpoint)?\.(com|us)$/.test(host)) {
    const v3 = /\/v3\/__(.+?)__;/.exec(href);
    to = v3 ? v3[1].replace(/^(https?:\/)([^/])/i, '$1/$2') : decoded((/(?:^|&)u=([^&]*)/i.exec(query)?.[1] ?? '').replace(/-/g, '%').replace(/_/g, '/'));
  }
  return /^https?:\/\//i.test(to) ? to : null;
}

/**
 * Whether tapping this link deserves a pause. `text` is what the link says (what the person reads). Warned about, and nothing else:
 * an address with a name in front of the "@" (the real place is after it), a bare IP address, letters swapped for look-alikes, and a
 * link whose text names a bank or a big brand but goes somewhere that is not theirs. A link that goes through a company's filter is judged by the
 * place behind it. `from`: who the message is from; a company's own mail may send its links through a mailing service.
 */
export function linkWarning(href: string, text: string, o: { from?: string } = {}): LinkWarning | null {
  let to = href.trim();
  for (let i = 0; i < 3; i++) { const next = behindFilter(to); if (!next) break; to = next; } // a filter may sit in front of another
  const h = hostOf(to);
  if (!h) return null;
  const { host } = h;
  if (h.userinfo) return { kind: 'userinfo', host, message: `This address has a name in front of an @, a trick to look like another site. It really goes to ${host}.` };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return { kind: 'ip', host, message: `This link goes to a bare number address (${host}), not to a named site.` };
  const brand = imitated(host);
  if (brand) return { kind: 'lookalike', host, message: `${readable(host)} imitates ${written(brand)}: it is not their address.` };
  if (foreignLetters(host)) return { kind: 'lookalike', host, message: `${host} is written with letters of another alphabet that can pass for ordinary ones.` };
  const said = DOMAINISH.exec(text.trim());
  if (said) {
    const shown = said[1].toLowerCase(), says = labelOf(shown);
    if (isBrand(says) && orgDomain(shown) !== orgDomain(host) && !isTheirs(says, labelOf(host)) && !(o.from && isTheirs(says, labelOf(o.from)))) {
      return { kind: 'mismatch', shown, host, message: `The link says ${shown}, but it goes to ${host}.` };
    }
  }
  return null;
}
