// Showing a message bigger or smaller than it was written. A sender gives sizes in many ways (14px, 11pt, "small", a line height in pixels), so a
// bigger page font alone changes little; here every fixed size in the message is changed instead. Sizes that follow the text around them (em, %)
// are left alone, because they follow by themselves. Pure, so it is tested in Node.

/** One of each unit in pixels. */
const PX: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, rem: 16 };
const WORDS: Record<string, number> = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32, 'xxx-large': 48 };
/** What <font size="1"> to <font size="7"> (and "+1", "-1") are in pixels. */
const FONT_TAG: [string, number][] = [['1', 10], ['2', 13], ['3', 16], ['4', 18], ['5', 24], ['6', 32], ['7', 48], ['-2', 10], ['-1', 13], ['+0', 16], ['+1', 18], ['+2', 24], ['+3', 32], ['+4', 48]];

/** Ordinary text grows by the whole amount, a headline only by as much as ordinary text does: it is big already, and would leave no room on a phone. */
const ORDINARY = 20;
const round = (n: number) => Math.round(n * 100) / 100;
export const grown = (px: number, k: number): number => round(px <= ORDINARY ? px * k : px + ORDINARY * (k - 1));

const SIZE = /(\d*\.?\d+)(px|pt|pc|in|cm|mm|rem)\b/gi;
const fixed = (value: string, k: number) => value.replace(SIZE, (_a, n: string, unit: string) => `${grown(Number(n) * PX[unit.toLowerCase()], k)}px`);
const PROPERTY = /((?:^|[;{\s])(font-size|line-height|font)\s*:\s*)([^;}]{1,300})/gi;

/** The sizes in one style (or a whole style sheet), changed by `k`. */
function scaleStyle(css: string, k: number): string {
  return css.replace(PROPERTY, (_all, before: string, prop: string, value: string) => {
    if (prop.toLowerCase() === 'font-size') return `${before}${fixed(value, k).replace(/^\s*(xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large)\b/i, (w) => `${grown(WORDS[w.trim().toLowerCase()], k)}px`)}`;
    return `${before}${fixed(value, k)}`; // line-height, or font: 12px/18px Arial (the names of fonts have no sizes in them)
  });
}

/** The message with every fixed text size in it changed by `k`. Only styles are touched, never the words. */
export function scaleText(html: string, k: number): string {
  if (k === 1) return html;
  return html
    .replace(/(<style\b[^>]{0,500}>)([\s\S]*?)(<\/style|$)/gi, (_a, open: string, css: string, close: string) => `${open}${scaleStyle(css, k)}${close}`)
    .replace(/<[a-z][^<>]*>/gi, (tag) => tag.replace(/(\sstyle\s*=\s*)("[^"]*"|'[^']*')/i, (_a, before: string, v: string) => `${before}${v[0]}${scaleStyle(v.slice(1, -1), k)}${v[0]}`));
}

/** The page's own rules for the sizes a <font> tag gives. */
export const fontTagRules = (k: number): string => (k === 1 ? '' : FONT_TAG.map(([v, px]) => `font[size="${v}"]{font-size:${grown(px, k)}px}`).join(''));
