// Who is watching a message: the pictures a sender puts in a mail so that it knows when, and how often, it was opened. Pure, so it is tested in Node.

export interface TrackerReport {
  /** How many tracking pictures the message holds. */
  count: number;
  /** Who they belong to, by name where it is known (Mailchimp), else by address. */
  who: string[];
}

// The mailing services, by a piece of the address their tracking pictures come from. Their mail is not bad: they all do this.
const SERVICES: [RegExp, string][] = [
  [/list-manage\.com|mailchimp\.com|mcusercontent\.com|chimpstatic\.com|mailchi\.mp/i, 'Mailchimp'],
  [/sendgrid\.(net|com)|sgmail|u\d+\.ct\.sendgrid/i, 'SendGrid'],
  [/mandrillapp\.com|mandrill\./i, 'Mandrill'],
  [/hubspot(email)?\.(com|net)|hs-analytics|hsforms|hubspotlinks|hs-sites/i, 'HubSpot'],
  [/marketo\.(com|net)|mktoresp|mkto-|mktossl/i, 'Marketo'],
  [/klaviyo\.com|klaviyomail/i, 'Klaviyo'],
  [/mailgun\.(org|com)|mailgun/i, 'Mailgun'],
  [/postmarkapp\.com|pstmrk\.it/i, 'Postmark'],
  [/sparkpostmail|spgo\.io|sparkpost\.com/i, 'SparkPost'],
  [/constantcontact\.com|ctctcdn|rs6\.net|r20\.rs6/i, 'Constant Contact'],
  [/createsend\.com|cmail\d*\.com|cmail\d*\.net/i, 'Campaign Monitor'],
  [/sendinblue|brevo\.com|sibautomation|sibforms|sendibt\d/i, 'Brevo'],
  [/mailjet\.com|mjt\.lu/i, 'Mailjet'],
  [/salesforce|exacttarget|s\d\.exct\.net|pardot\.com/i, 'Salesforce'],
  [/braze\.com|appboy|braze-images|iterable\.com|links\.iterable/i, 'Braze / Iterable'],
  [/customer\.io|cio-mail|customeriomail/i, 'Customer.io'],
  [/convertkit|ck\.page|kit\.com/i, 'Kit (ConvertKit)'],
  [/substack\.com|substackcdn/i, 'Substack'],
  [/beehiiv\.com|beehiivstatic/i, 'beehiiv'],
  [/activehosted\.com|activecampaign/i, 'ActiveCampaign'],
  [/linkedin\.com\/(emimp|e\/)|licdn\.com\/.*track/i, 'LinkedIn'],
  [/facebook(mail)?\.com\/email|fbcdn\.net\/.*track|facebook\.com\/tr/i, 'Facebook'],
  [/google-analytics\.com|doubleclick\.net|googleadservices|googlesyndication/i, 'Google ads'],
  [/amazonses\.com/i, 'Amazon SES'],
  [/emltrk\.com/i, 'Litmus'],
];

// What tracking pictures are called in the address, wherever they come from ("/wf/open?upn=...", "/email/open/abc123", "pixel.gif?id=1"), or the name of the server they come from.
const CALLED = /(?:^|[/._-])(?:opens?|pixel|beacon|track|tracking|trk|e\/o|o\.gif|1x1|impression)(?:[/._?=-]|$)/i;
const SERVER = /^(?:open|opens|pixel|beacon|track|tracking|trk)\d*\./i;
/** A picture file somebody is meant to look at ("open-house.jpg", "track-order.png"). */
const PICTURE = /\.(?:png|jpe?g|webp|avif|svg|heic)$/i;
/** An empty picture designs use to make room: the same file for everyone, so it tells nobody who opened the mail. */
const SPACER = /(?:^|\/)(?:spacer|blank|clear|transparent|trans|shim|empty)[\w-]*\.(?:gif|png)$/i;

const attr = (tag: string, name: string): string => { const m = new RegExp(`[\\s"'/]${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim(); };
/** A size in pixels as the tag gives it (its style first, as a browser does); null when it does not say, or says it in %. */
function px(tag: string, style: string, side: 'width' | 'height'): number | null {
  const m = new RegExp(`(?:^|[;\\s])${side}\\s*:\\s*(\\d+)(?:\\.\\d+)?(?:px)?\\s*(?:!important\\s*)?(?:;|$)`, 'i').exec(style) ?? /^(\d+)(?:\.\d+)?(?:px)?$/i.exec(attr(tag, side));
  return m ? Number(m[1]) : null;
}

/** Who a picture reports to, or null for one that is only a picture. A dot nobody can see is a tracker; so is one that is hidden or called one, unless it is a picture file or has a size to look at. */
function trackerOf(tag: string): { key: string; who: string } | null {
  const src = attr(tag, 'src').replace(/&amp;/g, '&');
  const m = /^(?:https?:)?\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/i.exec(src);
  if (!m) return null; // a picture that is part of the message itself (cid:, data:) tracks nobody
  const host = m[1].toLowerCase().replace(/:\d+$/, ''), path = m[2], query = m[3] ?? '';
  const style = attr(tag, 'style');
  const w = px(tag, style, 'width'), h = px(tag, style, 'height');
  const dot = (w !== null || h !== null) && (w ?? 0) <= 2 && (h ?? 0) <= 2;
  const hidden = /display\s*:\s*none|visibility\s*:\s*hidden/i.test(style);
  const sized = (w ?? 0) > 2 || (h ?? 0) > 2;
  const file = PICTURE.test(path);
  // Room in a design, and the second copy of a picture that a design shows on a phone and hides on a computer (a real file, with a class to switch it by), are not trackers.
  if (!query && (SPACER.test(path) || (file && attr(tag, 'class')))) return null;
  if (!dot && (sized || file || !(hidden || CALLED.test(path) || SERVER.test(host)))) return null;
  const service = SERVICES.find(([re]) => re.test(host) || re.test(src))?.[1];
  return { key: `${host}${path}`, who: service ?? host.replace(/^(www|track|tracking|open|click|email|mail|links?|e|t|trk|pixel|img|images?|cdn)\.(?=[^.]+\.)/, '') };
}

const IMG = /<img\b[^>]{0,2000}>/gi;

/**
 * The message without its tracking pictures, how many there were (the same address counted once) and whose. They are taken out before anything is
 * shown, so they stay blocked when you choose to see the pictures: what is taken out is nothing anyone could have looked at.
 */
export function withoutTrackers(html: string): TrackerReport & { html: string } {
  const seen = new Set<string>();
  const who: string[] = [];
  const out = html.replace(IMG, (tag) => {
    const t = trackerOf(tag);
    if (!t) return tag;
    seen.add(t.key);
    if (!who.includes(t.who)) who.push(t.who);
    return '';
  });
  return { html: out, count: seen.size, who };
}

/** The tracking pictures in a message. */
export function trackersIn(html: string): TrackerReport {
  const { count, who } = withoutTrackers(html);
  return { count, who };
}

/** "1 tracker (Mailchimp)", "3 trackers (Mailchimp, HubSpot and 1 more)". */
export function trackerWords(r: TrackerReport): string {
  if (!r.count) return '';
  const names = r.who.length > 2 ? `${r.who.slice(0, 2).join(', ')} and ${r.who.length - 2} more` : r.who.join(' and ');
  return `${r.count === 1 ? '1 tracker' : `${r.count} trackers`}${names ? ` (${names})` : ''}`;
}
