import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerGoesTo, answerPeople } from './answer.ts';

const ME = 'Meg@Firma.no';
const P = (...a: string[]) => a.map((address) => ({ name: '', address }));
const FROM = { account: ME, fromAddress: 'Hanne@firma.no' }, MINE = { account: ME, fromAddress: 'meg@firma.no' };
const body = (to: string[], cc: string[] = [], replyTo: string[] | undefined = undefined) => ({ to: P(...to), cc: P(...cc), ...(replyTo ? { replyTo: P(...replyTo) } : {}) });

test('a reply goes to whoever wrote the message, or to the address they want answers at', () => {
  assert.deepEqual(answerGoesTo('reply', FROM, null), { to: ['hanne@firma.no'], cc: [] });
  assert.deepEqual(answerGoesTo('reply', FROM, body(['meg@firma.no', 'per@x.no'], ['ola@x.no'])), { to: ['hanne@firma.no'], cc: [] });
  assert.deepEqual(answerGoesTo('reply', FROM, body(['meg@firma.no'], [], [])), { to: ['hanne@firma.no'], cc: [] });
  assert.deepEqual(answerGoesTo('reply', FROM, body(['meg@firma.no'], [], ['Sak-12@firma.no', 'sak-12@firma.no', ''])), { to: ['sak-12@firma.no'], cc: [] });
});

test('a reply to all goes to everyone else who got it, each once and never to yourself', () => {
  assert.deepEqual(answerGoesTo('replyAll', FROM, body(['meg@firma.no', 'Per@x.no', 'hanne@firma.no', 'per@x.no'], ['ola@x.no', 'PER@x.no', 'MEG@firma.no'])), { to: ['hanne@firma.no', 'per@x.no'], cc: ['ola@x.no'] });
  assert.deepEqual(answerGoesTo('replyAll', FROM, body(['meg@firma.no', 'hanne@firma.no'], ['ola@x.no'], ['sak@firma.no'])), { to: ['sak@firma.no'], cc: ['ola@x.no'] });
  assert.deepEqual(answerGoesTo('replyAll', FROM, null), { to: ['hanne@firma.no'], cc: [] }, 'until the message has been read only its writer is known');
});

test('answering what you wrote yourself goes to the ones you wrote it to', () => {
  assert.deepEqual(answerGoesTo('reply', MINE, body(['per@x.no', 'meg@firma.no'], ['ola@x.no'])), { to: ['per@x.no'], cc: [] });
  assert.deepEqual(answerGoesTo('replyAll', MINE, body(['per@x.no'], ['ola@x.no', 'meg@firma.no'])), { to: ['per@x.no'], cc: ['ola@x.no'] });
  assert.deepEqual(answerGoesTo('reply', MINE, body(['meg@firma.no'])), { to: ['meg@firma.no'], cc: [] }, 'a note to yourself');
  assert.deepEqual(answerGoesTo('reply', MINE, null), { to: [], cc: [] });
});

test('taking somebody out means the answer does not go to them; adding somebody leaves the rest to Outlook', () => {
  const by = { to: ['hanne@firma.no', 'per@x.no'], cc: ['ola@x.no'] };
  assert.deepEqual(answerPeople('replyAll', FROM, by, by, true), { adds: ['hanne@firma.no', 'per@x.no', 'ola@x.no'] });
  assert.deepEqual(answerPeople('replyAll', FROM, by, { to: [...by.to, 'ny@x.no'], cc: by.cc }, true), { adds: ['hanne@firma.no', 'per@x.no', 'ola@x.no'] });
  assert.deepEqual(answerPeople('replyAll', FROM, by, { to: ['hanne@firma.no'], cc: by.cc }, true), { exact: true });
  assert.deepEqual(answerPeople('replyAll', FROM, by, { to: by.to, cc: [] }, true), { exact: true });
  assert.deepEqual(answerPeople('replyAll', FROM, by, { to: ['hanne@firma.no', 'ola@x.no'], cc: ['per@x.no'] }, true), { exact: true }, 'moved from one field to the other');
  assert.deepEqual(answerPeople('replyAll', FROM, { to: ['hanne@firma.no'], cc: [] }, { to: ['hanne@firma.no', 'ny@x.no'], cc: [] }, false), {}, 'not known who else got it: Outlook puts them on');
  assert.deepEqual(answerPeople('reply', FROM, { to: ['hanne@firma.no'], cc: [] }, { to: ['ny@x.no'], cc: [] }, false), { exact: true }, 'a plain reply is only for the one who wrote it, read or not');
  assert.deepEqual(answerPeople('reply', FROM, { to: ['hanne@firma.no'], cc: [] }, { to: ['hanne@firma.no', 'ny@x.no'], cc: [] }, false), {});
  assert.deepEqual(answerPeople('reply', MINE, { to: ['per@x.no'], cc: [] }, { to: ['per@x.no'], cc: [] }, true), { exact: true }, 'Outlook would answer your own message to yourself');
});
