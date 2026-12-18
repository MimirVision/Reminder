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
];

// What tracking pictures are called in the address, wherever they come from.
const PIXEL_PATH = /(?:^|[/._-])(?:open|opens|pixel|beacon|track|tracking|trk|wf\/open|e\/o|o\.gif|spacer\.gif|1x1|blank\.gif|read|impression|imp)(?:[/._?=-]|$)/i;

function srcOf(tag: string): string {
  const m = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

const tiny = (tag: string) => [/\bwidth\s*=\s*["']?(\d+)(?!\d|%)/i, /\bheight\s*=\s*["']?(\d+)(?!\d|%)/i, /(?:[;"'\s])width\s*:\s*(\d+)px/i, /(?:[;"'\s])height\s*:\s*(\d+)px/i].some((r) => { const v = r.exec(tag); return !!v && Number(v[1]) <= 2; });

/** The tracking pictures in a message: one or two pixels in size, from a known mailing service, or named like one ("open.gif"). The same address counted once. */
export function trackersIn(html: string): TrackerReport {
  const seen = new Set<string>();
  const who: string[] = [];
  for (const tag of html.match(/<img\b[^>]{0,2000}>/gi) ?? []) {
    const src = srcOf(tag).replace(/&amp;/g, '&');
    const m = /^(?:https?:)?\/\/([^/?#]+)([^?#]*)/i.exec(src);
    if (!m) continue; // a picture that is part of the message itself (cid:, data:) tracks nobody
    const host = m[1].toLowerCase().replace(/:\d+$/, '');
    const service = SERVICES.find(([re]) => re.test(host) || re.test(src))?.[1];
    // A mailing service's own picture that is big and meant to be seen (a logo) is not a tracker; its tiny or "open"-named one is.
    const isTracker = tiny(tag) || PIXEL_PATH.test(m[2]) || (!!service && !/\.(png|jpe?g|webp|svg)(?:$|\?)/i.test(src) && !/\bwidth\s*=\s*["']?\d{3,}/i.test(tag));
    if (!isTracker) continue;
    const key = `${host}${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = service ?? host.replace(/^(www|track|tracking|open|click|email|mail|links?|e|t|trk|pixel|img|images?|cdn)\./, '');
    if (!who.includes(name)) who.push(name);
  }
  return { count: seen.size, who };
}

/** "1 tracker (Mailchimp)", "3 trackers (Mailchimp, HubSpot and 1 more)". */
export function trackerWords(r: TrackerReport): string {
  if (!r.count) return '';
  const names = r.who.length > 2 ? `${r.who.slice(0, 2).join(', ')} and ${r.who.length - 2} more` : r.who.join(' and ');
  return `${r.count === 1 ? '1 tracker' : `${r.count} trackers`}${names ? ` (${names})` : ''}`;
}
