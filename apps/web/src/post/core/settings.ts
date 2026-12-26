// The look and behaviour choices. Kept deliberately small: 8 checked accent colours (every one passes contrast on both grounds),
// theme, pure black for OLED, row size, and a colour per account. No free colour picker, so nothing can end up unreadable.

export type ThemePref = 'system' | 'light' | 'dark';
export type RowSize = 'compact' | 'comfortable' | 'roomy';
/** Two ways the same screens can look: Refined (warm, rounded cards) and Calm (plain, like the system apps). The stylesheet reads it as data-look on the app root. */
export type Look = 'refined' | 'calm';
export const LOOKS: [Look, string][] = [['refined', 'Refined'], ['calm', 'Calm']];
/** How big the text of a message is shown, and how much bigger (or smaller) than it was written that is. */
export type TextSize = 'small' | 'normal' | 'large' | 'larger' | 'largest';
export const TEXT_SIZES: [TextSize, string][] = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger'], ['largest', 'Largest']];
export const TEXT_SCALE: Record<TextSize, number> = { small: 0.9, normal: 1, large: 1.15, larger: 1.3, largest: 1.5 };
/** The accent each look is shown with until somebody picks another colour. */
export const LOOK_ACCENT: Record<Look, string> = { refined: 'ember', calm: 'ocean' };
/** What to save when the look changes: the look, and the accent with it when it is still the old look's own colour (a colour somebody picked stays). */
export function lookChange(s: { look: Look; accent: string }, look: Look): { look?: Look; accent?: string } {
  if (look === s.look) return {};
  return s.accent === LOOK_ACCENT[s.look] ? { look, accent: LOOK_ACCENT[look] } : { look };
}

export interface Accent { id: string; name: string; light: string; dark: string; tintLight: string; tintDark: string; inkLight: string; inkDark: string }

export const ACCENTS: Accent[] = [
  { id: 'ember', name: 'Ember', light: '#BC3D1A', dark: '#F08A66', tintLight: '#FBEAE4', tintDark: '#3A2019', inkLight: '#8F2F14', inkDark: '#F4B8A3' },
  { id: 'ocean', name: 'Ocean', light: '#1C5FD1', dark: '#6BA0F2', tintLight: '#E5EEFC', tintDark: '#17263F', inkLight: '#154699', inkDark: '#B3CDF7' },
  { id: 'forest', name: 'Forest', light: '#1F7A4D', dark: '#5FD39A', tintLight: '#E3F3EB', tintDark: '#14301F', inkLight: '#165A39', inkDark: '#A6E6C6' },
  { id: 'plum', name: 'Plum', light: '#8A3FB8', dark: '#C79AEB', tintLight: '#F1E8F8', tintDark: '#2C1B3A', inkLight: '#652C87', inkDark: '#DEC4F3' },
  { id: 'rose', name: 'Rose', light: '#C2305F', dark: '#F28AAB', tintLight: '#FBE6ED', tintDark: '#3A1824', inkLight: '#8E2347', inkDark: '#F6B9CD' },
  { id: 'teal', name: 'Teal', light: '#0B6B63', dark: '#3FBFB0', tintLight: '#DDF1EE', tintDark: '#0F2E2B', inkLight: '#084F49', inkDark: '#9BE0D8' },
  { id: 'amber', name: 'Amber', light: '#A35B00', dark: '#F0B04A', tintLight: '#FBEFD9', tintDark: '#35260C', inkLight: '#774300', inkDark: '#F6D597' },
  { id: 'slate', name: 'Slate', light: '#3E4A5E', dark: '#A9B6CC', tintLight: '#E7EAF0', tintDark: '#232A36', inkLight: '#2C3544', inkDark: '#CBD4E2' },
];

/** Colours an account can have (shown as the badge on each row). */
export const ACCOUNT_COLOURS = ['#1F5FBF', '#0B6B63', '#8A3FB8', '#C2305F', '#A35B00', '#3E4A5E'];

export interface Snippet { name: string; text: string }
/** The most quick replies, and how long each part may be. */
export const SNIPPET_MAX = 12;
export const LOCK_MINUTES = [0, 1, 5, 15] as const;

export const STARTER_SNIPPETS: Snippet[] = [
  { name: 'Thanks', text: 'Thank you, that helps.' },
  { name: 'Will get back', text: 'Thanks for your message. I will get back to you shortly.' },
  { name: 'Received', text: 'Received, thank you.' },
];

export interface Settings {
  theme: ThemePref;
  look: Look;
  accent: string;
  pureBlack: boolean;
  rowSize: RowSize;
  textSize: TextSize;
  /** In dark mode, show a plain message on the dark page too. Designed mail keeps its own colours either way. */
  darkMail: boolean;
  accountColours: Record<string, string>;
  swipeRight: 'archive' | 'read' | 'flag' | 'delete';
  swipeLeft: 'flag' | 'delete' | 'read';
  blockImages: boolean;
  /** Sender addresses (lower case) whose remote images always load, even while images are blocked. */
  trustedImageSenders: string[];
  /** Senders (lower case) you have said are fine, so Post does not warn about them again. */
  fineSenders: string[];
  signature: string;
  undoSend: number; // seconds
  /** Take the tracking out of the addresses in a message's links (utm_source, fbclid ...). */
  cleanLinks: boolean;
  /** Stop and say so before opening a link that goes somewhere other than it says. */
  warnLinks: boolean;
  /** Lock Post with this phone's Face ID, Touch ID or passcode: after how many minutes away it asks again (null: no lock). */
  lockAfter: number | null;
  /** Cover the screen the moment Post is left, so the app switcher shows no mail. */
  coverScreen: boolean;
  /** Short texts to put into a message with one tap. */
  snippets: Snippet[];
  /** After sending an answer, archive the conversation it was in. */
  sendArchive: boolean;
  /** Before a message goes, ask about the slips that cannot be taken back: a forgotten attachment, no subject, a cut-off address. */
  sendChecks: boolean;
  /** Messages that answer each other are one row in the list, and one conversation when opened. */
  threads: boolean;
  /** One row per sender in Transactions, Updates and Promotions. */
  digest: boolean;
  /** Post archives a promotion by itself when it is older than this many days (0: never; the default). */
  autoClean: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system', look: 'refined', accent: 'ember', pureBlack: false, rowSize: 'comfortable', textSize: 'normal', darkMail: true, accountColours: {},
  swipeRight: 'archive', swipeLeft: 'flag', blockImages: true, trustedImageSenders: [], fineSenders: [], signature: '', undoSend: 10, sendChecks: true, cleanLinks: true, warnLinks: true, lockAfter: null, coverScreen: false, snippets: STARTER_SNIPPETS, sendArchive: false, threads: true, digest: true, autoClean: 0,
};

const ONE_OF = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

/** Quick replies as saved: a name and a text each, no empty ones, the same name once, at most twelve. */
export function readSnippets(list: unknown[]): Snippet[] {
  const out: Snippet[] = [];
  for (const x of list) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 40) : '';
    const text = typeof o.text === 'string' ? o.text.slice(0, 2000) : '';
    if (name && text.trim() && !out.some((y) => y.name.toLowerCase() === name.toLowerCase())) out.push({ name, text });
    if (out.length >= SNIPPET_MAX) break;
  }
  return out;
}

/** A list of addresses as saved: lower case, each once, at most 500. */
const readAddresses = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((a): a is string => typeof a === 'string' && a.includes('@')).map((a) => a.toLowerCase()))].slice(0, 500) : []);

/** Reads saved settings defensively: anything unknown or corrupt falls back to the default instead of breaking the app. */
export function loadSettings(raw: unknown): Settings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const colours: Record<string, string> = {};
  if (o.accountColours && typeof o.accountColours === 'object') {
    for (const [k, v] of Object.entries(o.accountColours as Record<string, unknown>)) if (typeof v === 'string' && ACCOUNT_COLOURS.includes(v)) colours[k] = v;
  }
  return {
    theme: ONE_OF(o.theme, ['system', 'light', 'dark'], d.theme),
    look: ONE_OF(o.look, ['refined', 'calm'], d.look),
    accent: ACCENTS.some((a) => a.id === o.accent) ? String(o.accent) : d.accent,
    pureBlack: o.pureBlack === true,
    rowSize: ONE_OF(o.rowSize, ['compact', 'comfortable', 'roomy'], d.rowSize),
    textSize: ONE_OF(o.textSize, TEXT_SIZES.map(([v]) => v), d.textSize),
    darkMail: o.darkMail !== false,
    accountColours: colours,
    swipeRight: ONE_OF(o.swipeRight, ['archive', 'read', 'flag', 'delete'], d.swipeRight),
    swipeLeft: ONE_OF(o.swipeLeft, ['flag', 'delete', 'read'], d.swipeLeft),
    blockImages: o.blockImages !== false,
    trustedImageSenders: readAddresses(o.trustedImageSenders),
    fineSenders: readAddresses(o.fineSenders),
    signature: typeof o.signature === 'string' ? o.signature.slice(0, 500) : '',
    undoSend: [0, 5, 10, 20, 30].includes(Number(o.undoSend)) ? Number(o.undoSend) : d.undoSend,
    sendChecks: o.sendChecks !== false,
    cleanLinks: o.cleanLinks !== false,
    warnLinks: o.warnLinks !== false,
    lockAfter: (LOCK_MINUTES as readonly number[]).includes(Number(o.lockAfter)) && o.lockAfter !== null && o.lockAfter !== '' ? Number(o.lockAfter) : null,
    coverScreen: o.coverScreen === true,
    snippets: Array.isArray(o.snippets) ? readSnippets(o.snippets) : d.snippets,
    sendArchive: o.sendArchive === true,
    threads: o.threads !== false,
    digest: o.digest !== false,
    autoClean: [0, 3, 7, 14, 30].includes(Number(o.autoClean)) ? Number(o.autoClean) : d.autoClean,
  };
}

/** The colour of an account's badge: the chosen one, else the next free colour in order. */
export function accountColour(email: string, accounts: string[], chosen: Record<string, string>): string {
  if (chosen[email]) return chosen[email];
  const used = new Set(accounts.filter((a) => a !== email).map((a) => chosen[a]).filter(Boolean));
  const idx = Math.max(0, accounts.indexOf(email));
  const free = ACCOUNT_COLOURS.filter((c) => !used.has(c));
  return free[idx % free.length] ?? ACCOUNT_COLOURS[idx % ACCOUNT_COLOURS.length];
}

/** How the letters on an avatar are coloured: saturation and lightness (in %) of the background and of the letters. The hue is the sender's own. */
export interface AvatarTone { bgS: number; bgL: number; fgS: number; fgL: number }
export function avatarTone(look: Look, dark: boolean): AvatarTone {
  if (look === 'calm') return dark ? { bgS: 18, bgL: 27, fgS: 48, fgL: 85 } : { bgS: 30, bgL: 90, fgS: 42, fgL: 30 };
  return dark ? { bgS: 34, bgL: 25, fgS: 80, fgL: 86 } : { bgS: 62, bgL: 91, fgS: 62, fgL: 28 };
}

/** CSS variables for the chosen look. Applied on the app root, so the stylesheet only uses var(--…). */
export function themeVars(s: Settings, dark: boolean): Record<string, string> {
  const a = ACCENTS.find((x) => x.id === s.accent) ?? ACCENTS[0];
  const calm = s.look === 'calm';
  const t = avatarTone(s.look, dark);
  const av = { '--avs': `${t.bgS}%`, '--avb': `${t.bgL}%`, '--avt': `${t.fgS}%`, '--avf': `${t.fgL}%` };
  if (!dark) {
    const ground = calm ? { '--bg': '#F2F2F7', '--card': '#FFFFFF', '--ink': '#1C1C1E', '--mu': '#68686E', '--ln': '#DCDCE1' } : { '--bg': '#F2F3F5', '--card': '#FFFFFF', '--ink': '#1E2430', '--mu': '#5B6472', '--ln': '#E4E7EC' };
    return { ...ground, '--ac': a.light, '--on': '#FFFFFF', '--at': a.light, '--tint': a.tintLight, '--ti': a.inkLight, '--ok': '#1F7A4D', '--bad': '#B3261E', '--wb': '#FFF0CC', '--wi': '#6B4A00', ...av };
  }
  const black = s.pureBlack;
  const ground = calm
    ? { '--bg': black ? '#000000' : '#0C0C0E', '--card': black ? '#121214' : '#1C1C1E', '--ink': '#F2F2F7', '--mu': '#9A9AA2', '--ln': black ? '#1F1F22' : '#38383A' }
    : { '--bg': black ? '#000000' : '#0F1217', '--card': black ? '#0E1013' : '#1A1F27', '--ink': '#EEF0F3', '--mu': '#A3ABB8', '--ln': black ? '#1C2027' : '#2A303A' };
  return { ...ground, '--ac': a.dark, '--on': '#0F1217', '--at': a.dark, '--tint': a.tintDark, '--ti': a.inkDark, '--ok': '#5FD39A', '--bad': '#F2807A', '--wb': '#3A3017', '--wi': '#F2D28A', ...av };
}

export const ROW_HEIGHT: Record<RowSize, number> = { compact: 64, comfortable: 78, roomy: 92 };
