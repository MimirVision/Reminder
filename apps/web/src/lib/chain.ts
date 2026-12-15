// A store chain ("Coop Obs Bygg") is a category place whose category is "chain:<name>": any shop with that name or brand counts.
export const CHAIN_PREFIX = 'chain:';
export const isChain = (cat: unknown): cat is string => typeof cat === 'string' && cat.startsWith(CHAIN_PREFIX) && cat.length > CHAIN_PREFIX.length;
export const chainName = (cat: string): string => (isChain(cat) ? cat.slice(CHAIN_PREFIX.length) : cat);
/** Tidy what was typed ("  coop   OBS bygg ") into the stored category. Returns null when there is nothing usable. */
export function chainCategory(input: string): string | null {
  const name = input.replace(/\s+/g, ' ').replace(/[^\p{L}\p{N} &'.\-+]/gu, '').trim().slice(0, 40);
  const nice = name.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());
  return nice.length >= 2 ? `${CHAIN_PREFIX}${nice}` : null;
}
/** The Overpass filter value (a case-insensitive regular expression) that finds a chain's shops: the words in order, a space or a hyphen between. */
export function chainPattern(cat: string): string {
  const words = chainName(cat).split(/[\s-]+/).filter(Boolean);
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&').replace(/"/g, '');
  return words.map(esc).join('[ -]');
}
/** The Overpass query for a chain around a point. */
export function chainQuery(cat: string, lat: number, lon: number, radiusM: number): string {
  const p = chainPattern(cat);
  const around = `(around:${Math.round(radiusM)},${lat},${lon})`;
  return `[out:json][timeout:25];(nwr["name"~"${p}",i]${around};nwr["brand"~"${p}",i]${around};);out center tags;`;
}
