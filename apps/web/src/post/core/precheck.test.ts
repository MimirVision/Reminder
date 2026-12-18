import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brokenAddresses, checkBeforeSend, likelyTypos, mentionsAttachment, type PrecheckInput } from './precheck.ts';

const base: PrecheckInput = { mode: 'new', subject: 'Hei', body: 'Ses på lørdag', to: 'anna@x.no', files: 0 };

test('words that say something is attached, in Norwegian and English', () => {
  for (const t of ['Se vedlagt rapport.', 'Her er vedlegget', 'Jeg legger ved CV-en min', 'Fakturaen ligger ved', 'Please see the attached file', 'I have attached the contract', 'Attachment below', 'Enclosed you will find', 'VEDLAGT: tilbud', 'Vedlagte filer']) assert.equal(mentionsAttachment(t), true, t);
});

test('the same words said the other way round, or about something else, do not count', () => {
  for (const t of ['Ingen vedlegg denne gangen', 'Mailen er uten vedlegg', 'There are no attachments', 'sent without attachment', "Don't forget to bring the file", 'Vi ses i morgen', 'I am attachedtothis', 'detached house', 'Takk for sist']) assert.equal(mentionsAttachment(t), false, t);
});

test('a quoted line is someone else\'s text: its "attached" does not count', () => {
  assert.equal(mentionsAttachment('Takk, ser bra ut!\n\n> Se vedlagt rapport.\n> Mvh Ola'), false);
  assert.equal(mentionsAttachment('Se vedlagt.\n> gammelt'), true);
});

test('pieces of an address field that try to be an address but are not whole', () => {
  assert.deepEqual(brokenAddresses('anna@x.no, kari@gmail'), ['kari@gmail']);
  assert.deepEqual(brokenAddresses('anna@x.no; @x.no; ola@'), ['@x.no', 'ola@']);
  assert.deepEqual(brokenAddresses('Anna Larsen <anna@x.no>, "Kari N" <kari@y.no>'), []);
  assert.deepEqual(brokenAddresses('anna@x'), ['anna@x']);
  assert.deepEqual(brokenAddresses('ola+tag@firma.no, æøå@blå.no'), []);
  assert.deepEqual(brokenAddresses('Anna, Kari'), []); // names without an @ are only names
  assert.deepEqual(brokenAddresses(''), []);
});

test('well-known domains that were mistyped are named', () => {
  assert.deepEqual(likelyTypos('anna@gmial.com, kari@gmail.com, ola@HOTMIAL.com'), [['anna@gmial.com', 'gmail.com'], ['ola@hotmial.com', 'hotmail.com']]);
  assert.deepEqual(likelyTypos('anna@firma.no'), []);
  assert.deepEqual(likelyTypos('x@gmail.con'), [['x@gmail.con', 'gmail.com']]);
});

test('a message that is fine has nothing to ask about', () => {
  assert.deepEqual(checkBeforeSend(base), []);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'reply', subject: '', body: 'Takk!' }), []);
});

test('no subject is asked about for a new message, a draft and a forward, never for a reply', () => {
  assert.deepEqual(checkBeforeSend({ ...base, subject: '  ' }).map((i) => i.id), ['subject']);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'draft', subject: '' }).map((i) => i.id), ['subject']);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'forward', subject: '' }).map((i) => i.id), ['subject']);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'replyAll', subject: '' }), []);
});

test('an attachment that is mentioned and missing is asked about, unless something is attached or it is a forward', () => {
  assert.deepEqual(checkBeforeSend({ ...base, body: 'Se vedlagt tilbud' }).map((i) => i.id), ['attachment']);
  assert.deepEqual(checkBeforeSend({ ...base, body: 'Se vedlagt tilbud', files: 1 }), []);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'draft', body: 'Se vedlagt tilbud', kept: 2 }), []);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'forward', body: 'Se vedlagt' }), []);
  assert.deepEqual(checkBeforeSend({ ...base, mode: 'reply', subject: '', body: 'Her er vedlegget' }).map((i) => i.id), ['attachment']);
});

test('a cut-off address and a mistyped domain are said, in every field, and all slips come together', () => {
  const r = checkBeforeSend({ ...base, to: 'anna@x.no, kari@gmail', cc: 'ola@gmial.com', bcc: 'x@', subject: '', body: 'vedlagt' });
  assert.deepEqual(r.map((i) => i.id), ['address', 'address', 'subject', 'attachment']);
  assert.match(r[0].title, /“kari@gmail”|“x@”/);
  assert.match(r[1].title, /gmail\.com/);
});
