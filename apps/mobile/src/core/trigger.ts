import type { MemoryRow, PlaceRow } from './types.ts';

export type Trigger = 'arrive' | 'leave' | 'none';

/** What a to-do does when you are at its place. "No ping" on the to-do always wins; "when I leave" is an explicit choice and still rings at a
 *  quiet place; a plain to-do at a quiet place (a list of house jobs kept at Home) never rings on arrival. */
export function effectiveTrigger(m: Pick<MemoryRow, 'place_trigger'>, place: Pick<PlaceRow, 'silent'> | null | undefined): Trigger {
  if (m.place_trigger === 'none') return 'none';
  if (m.place_trigger === 'leave') return 'leave';
  return place?.silent ? 'none' : 'arrive';
}
