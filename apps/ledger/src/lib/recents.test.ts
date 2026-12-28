import { describe, expect, it } from 'vitest';
import { parseRecents, withRecent, type Recent } from './recents';

describe('recents', () => {
  it('puts the latest first and keeps each only once', () => {
    let list: Recent[] = [];
    for (const r of [{ kind: 'task', id: 'a' }, { kind: 'client', id: 'a' }, { kind: 'task', id: 'b' }, { kind: 'task', id: 'a' }] as Recent[]) list = withRecent(list, r);
    expect(list).toEqual([{ kind: 'task', id: 'a' }, { kind: 'task', id: 'b' }, { kind: 'client', id: 'a' }]);
  });

  it('keeps only so many', () => {
    let list: Recent[] = [];
    for (let i = 0; i < 9; i++) list = withRecent(list, { kind: 'task', id: `t${i}` }, 3);
    expect(list.map((r) => r.id)).toEqual(['t8', 't7', 't6']);
  });

  it('reads what is stored, and nothing from anything else', () => {
    expect(parseRecents('[{"kind":"client","id":"c1","name":"x"},{"kind":"page","id":"p"},null,{"kind":"task"}]')).toEqual([{ kind: 'client', id: 'c1' }]);
    for (const raw of [null, '', 'oops', '{}', '"a"']) expect(parseRecents(raw)).toEqual([]);
  });
});
