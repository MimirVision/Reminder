// Showing a plain mail on a dark page. Its writer chose colours for white paper, so black becomes light, and a colour that would be hard to read
// becomes a lighter one of the same kind. What has a ground of its own (a yellow marking, a warning box) keeps it, with its own text colour. These are
// the colour sums and the rewriting of one style; walking through the message is in ui/darkmail.ts. Pure, so it is tested in Node.

export interface Rgb { r: number; g: number; b: number; a: number }
/** The colours of the page a mail is shown on. */
export interface Ground { bg: string; ink: string; mu: string; line: string; chip: string; link: string }

const NAMED: Record<string, string> = {
  black: '#000000', windowtext: '#000000', buttontext: '#000000', white: '#ffffff', window: '#ffffff', silver: '#c0c0c0', gray: '#808080', grey: '#808080', red: '#ff0000', maroon: '#800000', yellow: '#ffff00', olive: '#808000',
  lime: '#00ff00', green: '#008000', aqua: '#00ffff', cyan: '#00ffff', teal: '#008080', blue: '#0000ff', navy: '#000080', fuchsia: '#ff00ff', magenta: '#ff00ff', purple: '#800080', orange: '#ffa500', brown: '#a52a2a', gold: '#ffd700', pink: '#ffc0cb',
  crimson: '#dc143c', tomato: '#ff6347', coral: '#ff7f50', salmon: '#fa8072', indigo: '#4b0082', violet: '#ee82ee', darkblue: '#00008b', mediumblue: '#0000cd', midnightblue: '#191970', royalblue: '#4169e1', steelblue: '#4682b4', dodgerblue: '#1e90ff',
  darkred: '#8b0000', firebrick: '#b22222', darkgreen: '#006400', forestgreen: '#228b22', seagreen: '#2e8b57', darkorange: '#ff8c00', dimgray: '#696969', dimgrey: '#696969', darkgray: '#a9a9a9', darkgrey: '#a9a9a9', lightgray: '#d3d3d3', lightgrey: '#d3d3d3',
  slategray: '#708090', slategrey: '#708090', darkslategray: '#2f4f4f', darkslategrey: '#2f4f4f', gainsboro: '#dcdcdc', whitesmoke: '#f5f5f5', snow: '#fffafa', ivory: '#fffff0', ghostwhite: '#f8f8ff', floralwhite: '#fffaf0', aliceblue: '#f0f8ff',
  lightyellow: '#ffffe0', lemonchiffon: '#fffacd', beige: '#f5f5dc', lavender: '#e6e6fa', lightblue: '#add8e6', lightgreen: '#90ee90', khaki: '#f0e68c',
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const part = (v: string, of: number) => clamp(v.endsWith('%') ? (parseFloat(v) / 100) * of : parseFloat(v), 0, of);

/** A colour as mail writes it (#036, rgb(0, 51, 102), navy, windowtext). Null for anything else. */
export function parseColour(value: string): Rgb | null {
  const v = value.trim().toLowerCase().replace(/\s*!important$/, '');
  const named = Object.hasOwn(NAMED, v) ? NAMED[v] : v;
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(named)?.[1];
  if (hex && (named[0] === '#' || hex.length === 6)) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const at = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: at(0), g: at(2), b: at(4), a: full.length === 8 ? at(6) / 255 : 1 };
  }
  const fn = /^(rgb|hsl)a?\(([^()]{1,80})\)$/.exec(v);
  if (!fn) return null;
  const n = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (n.length < 3 || n.slice(0, 4).some((x) => Number.isNaN(parseFloat(x)))) return null;
  const a = n[3] === undefined ? 1 : part(n[3], 1);
  if (fn[1] === 'rgb') return { r: part(n[0], 255), g: part(n[1], 255), b: part(n[2], 255), a };
  return { ...fromHsl(((parseFloat(n[0]) % 360) + 360) % 360, part(n[1], 1) || parseFloat(n[1]) / 100, part(n[2], 1) || parseFloat(n[2]) / 100), a };
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return { r: f(0), g: f(8), b: f(4), a: 1 };
}
function toHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z), min = Math.min(x, y, z), d = max - min, l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l };
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)), l };
}

const luminance = ({ r, g, b }: Rgb): number => { const f = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
/** How well one colour reads on the other: 1 (not at all) to 21. 4.5 is the usual limit for text. */
export function contrast(a: Rgb, b: Rgb): number { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const hexOf = ({ r, g, b }: Rgb) => `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
const overWhite = (c: Rgb): Rgb => ({ r: c.r * c.a + 255 * (1 - c.a), g: c.g * c.a + 255 * (1 - c.a), b: c.b * c.a + 255 * (1 - c.a), a: 1 });

const READS = 4.7;

/** The colour to write with on the dark page instead of `value`: the same when it reads well there, else a lighter one of the same kind. Not a colour, or one that hides text on purpose: as it was. */
export function onDark(value: string, bg: string): string {
  const c = parseColour(value), ground = parseColour(bg);
  if (!c || !ground || c.a < 0.2) return value;
  const from = overWhite(c);
  if (c.a === 1 && contrast(from, ground) >= READS) return value;
  const { h, s, l } = toHsl(from);
  const grey = s < 0.14;
  // Greys keep their order (black is the brightest, a grey remark stays quieter); a colour is lifted only as far as it takes to read it.
  for (let to = grey ? 0.92 - l * 0.45 : Math.max(l, 0.5); to <= 1; to += 0.03) {
    const x = fromHsl(h, grey ? s : Math.min(s, 0.85), Math.min(to, 0.96));
    if (contrast(x, ground) >= READS) return hexOf(x);
  }
  return '#ffffff';
}

/** A ground that is only paper: none, see-through, white or nearly white. */
export function isPaper(value: string): boolean {
  const v = value.trim().toLowerCase().replace(/\s*!important$/, '');
  if (!v || /^(?:none|transparent|inherit|initial|unset|revert)\b/.test(v)) return true;
  const c = parseColour(v) ?? parseColour(v.split(/\s+(?![^(]*\))/)[0]); // "background: white", "background:#fff none repeat"
  return !!c && (c.a < 0.05 || (luminance(overWhite(c)) >= 0.86 && toHsl(overWhite(c)).s < 0.5));
}

const DECLARATION = /([\w-]+)(\s*:\s*)((?:[^;"'(]|"[^"]*"|'[^']*'|\([^)]*\))*)(;|$)/g;
const COLOUR = /#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^()]{1,80}\)|\b(?:black|windowtext|white|silver|gr[ae]y|lightgr[ae]y|darkgr[ae]y|navy|blue|red|green|maroon)\b/gi;

/** The ground (background) a style gives, or null when it gives none. */
export function groundOf(style: string): string | null {
  let found: string | null = null;
  for (const m of style.matchAll(DECLARATION)) if (/^background(?:-color|-image)?$/i.test(m[1])) { const v = m[3].trim(); if (!isPaper(v) || found === null) found = v; }
  return found;
}
/** The text colour a style gives, or null. */
export function inkOf(style: string): string | null {
  let found: string | null = null;
  for (const m of style.matchAll(DECLARATION)) if (m[1].toLowerCase() === 'color') found = m[3].replace(/\s*!important\s*$/i, '').trim();
  return found;
}

/** One style as it should be on the dark page: text colours that read there, no white ground, and lines that are neither glaring nor lost. Everything else is left exactly as written. */
export function darkStyle(style: string, g: Ground): string {
  return style.replace(DECLARATION, (all, prop: string, colon: string, value: string, end: string) => {
    const p = prop.toLowerCase();
    if (p === 'color' || p === '-webkit-text-fill-color') { const keep = /\s*!important\s*$/i.exec(value)?.[0] ?? ''; return `${prop}${colon}${onDark(value.replace(/\s*!important\s*$/i, ''), g.bg)}${keep}${end}`; }
    if (/^background(?:-color)?$/.test(p)) return isPaper(value) ? '' : all;
    if (p === 'color-scheme') return '';
    if (/^border(?:-(?:top|right|bottom|left))?(?:-color)?$/.test(p)) return `${prop}${colon}${value.replace(COLOUR, () => g.line)}${end}`;
    return all;
  });
}

/** Whether a style sheet of the mail only dresses text: no ground of its own beyond paper, no pictures, and no dark look of its own. */
export function plainSheet(css: string): boolean {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  if (/prefers-color-scheme/i.test(s)) return false;
  for (const m of s.matchAll(/(?:^|[{;\s])background(?:-color|-image)?\s*:\s*([^;}]{0,400})/gi)) if (!isPaper(m[1])) return false;
  return true;
}

/** A style sheet of a plain mail as it should be on the dark page. */
export function darkSheet(css: string, g: Ground): string {
  return css.replace(/((?:^|[{;\s])(?:color|-webkit-text-fill-color)\s*:\s*)([^;}]{1,80})/gi, (_a, pre: string, v: string) => { const keep = /\s*!important\s*$/i.exec(v)?.[0] ?? ''; return `${pre}${onDark(v.replace(/\s*!important\s*$/i, ''), g.bg)}${keep}`; })
    .replace(/((?:^|[{;\s])background(?:-color)?\s*:\s*)([^;}]{1,200})/gi, (all, pre: string, v: string) => (isPaper(v) ? `${pre}transparent` : all));
}
