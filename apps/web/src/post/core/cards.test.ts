import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeWhen as when, parseIcs, parseVcf } from './cards.ts';

// Newer Intl data writes "Sunday, 20 December", older "Sunday 20 December": the tests do not care which.
const describeWhen = (e: Parameters<typeof when>[0], l?: string) => when(e, l).replace(/(day),/g, '$1');

const OUTLOOK = [
  'BEGIN:VCALENDAR', 'METHOD:REQUEST', 'PRODID:Microsoft Exchange Server 2010', 'VERSION:2.0',
  'BEGIN:VTIMEZONE', 'TZID:W. Europe Standard Time', 'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'END:STANDARD', 'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'ORGANIZER;CN=Ola Hansen:MAILTO:ola@firma.no',
  'ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;CN=Maja Berg:MAILTO:maja@firma.no',
  'ATTENDEE;ROLE=REQ-PARTICIPANT;CN=Kari:MAILTO:kari@firma.no',
  'DESCRIPTION:Hei\\nVi tar et møte om budsjettet\\, og litt til.',
  'SUMMARY:Budsjettmøte 2027',
  'DTSTART;TZID=W. Europe Standard Time:20261220T100000',
  'DTEND;TZID=W. Europe Standard Time:20261220T113000',
  'LOCATION:Møterom 4\\, 3. etasje',
  'BEGIN:VALARM', 'TRIGGER:-PT15M', 'DESCRIPTION:Reminder', 'ACTION:DISPLAY', 'END:VALARM',
  'END:VEVENT', 'END:VCALENDAR',
].join('\r\n');

test('an Outlook invitation: title, who, where, what it says, with the alarm left out', () => {
  const [e] = parseIcs(OUTLOOK);
  assert.equal(e.title, 'Budsjettmøte 2027');
  assert.equal(e.organizer, 'Ola Hansen');
  assert.equal(e.attendees, 2);
  assert.equal(e.location, 'Møterom 4, 3. etasje');
  assert.equal(e.description, 'Hei\nVi tar et møte om budsjettet, og litt til.');
  assert.equal(e.method, 'REQUEST');
  assert.equal(e.cancelled, false);
  assert.equal(e.start?.zone, 'W. Europe Standard Time');
});

test('a clock time in a named zone is shown as written, with the zone', () => {
  const [e] = parseIcs(OUTLOOK);
  assert.equal(describeWhen(e, 'en-GB'), 'Sunday 20 December 2026, 10:00 to 11:30 (W. Europe Standard Time)');
});

test('a UTC time is turned into the phone\'s own clock time; an all-day event has no clock', () => {
  const [u] = parseIcs('BEGIN:VEVENT\nSUMMARY:Lunsj\nDTSTART:20261220T110000Z\nDTEND:20261220T120000Z\nEND:VEVENT');
  const when = describeWhen(u, 'en-GB');
  // whichever day that is where the test runs (11:00 UTC is already the next day in New Zealand), it is this phone's own day and clock
  const local = new Date(Date.UTC(2026, 11, 20, 11, 0));
  const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  assert.match(when, /^\w+day \d{1,2} December 2026, \d{2}:\d{2} to \d{2}:\d{2}$/);
  assert.ok(when.endsWith(`${clock(local)} to ${clock(new Date(local.getTime() + 3_600_000))}`), when);
  assert.ok(when.includes(`${local.getDate()} December`), when);
  const [a] = parseIcs('BEGIN:VEVENT\nSUMMARY:Ferie\nDTSTART;VALUE=DATE:20270307\nDTEND;VALUE=DATE:20270310\nEND:VEVENT');
  assert.equal(a.start?.allDay, true);
  assert.equal(describeWhen(a, 'en-GB'), 'Sunday 7 March 2027 to Tuesday 9 March 2027');
  const [one] = parseIcs('BEGIN:VEVENT\nSUMMARY:Fridag\nDTSTART;VALUE=DATE:20270307\nDTEND;VALUE=DATE:20270308\nEND:VEVENT');
  assert.equal(describeWhen(one, 'en-GB'), 'Sunday 7 March 2027');
});

test('a cancelled meeting says so, however it says it', () => {
  assert.equal(parseIcs('BEGIN:VCALENDAR\nMETHOD:CANCEL\nBEGIN:VEVENT\nSUMMARY:X\nDTSTART:20261220T110000Z\nEND:VEVENT\nEND:VCALENDAR')[0].cancelled, true);
  assert.equal(parseIcs('BEGIN:VEVENT\nSUMMARY:X\nSTATUS:CANCELLED\nDTSTART:20261220T110000Z\nEND:VEVENT')[0].cancelled, true);
});

test('folded lines are joined, a colon inside a quoted parameter is not the end of the name, and damaged text gives nothing', () => {
  const [e] = parseIcs('BEGIN:VEVENT\r\nSUMMARY:En veldig lang tittel som er brutt\r\n  over to linjer\r\nORGANIZER;CN="Hansen: Ola":mailto:o@x.no\r\nDTSTART:20261220T110000Z\r\nEND:VEVENT');
  assert.equal(e.title, 'En veldig lang tittel som er brutt over to linjer');
  assert.equal(e.organizer, 'Hansen: Ola');
  assert.deepEqual(parseIcs('hello world'), []);
  assert.deepEqual(parseIcs('BEGIN:VEVENT\nSUMMARY:Uferdig'), []);
  assert.equal(parseIcs('BEGIN:VEVENT\nDTSTART:garbage\nSUMMARY:X\nEND:VEVENT')[0].start, null);
});

test('a contact card: name, company, numbers, addresses', () => {
  const [p] = parseVcf('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Berg;Maja;;;\r\nFN:Maja Berg\r\nORG:Firma AS;Salg\r\nTITLE:Leder\r\nTEL;TYPE=CELL:+47 900 00 000\r\nTEL;TYPE=WORK:22 00 00 00\r\nEMAIL;TYPE=INTERNET:maja@firma.no\r\nADR;TYPE=WORK:;;Storgata 1;Oslo;;0150;Norge\r\nNOTE:Hei\\, du\r\nEND:VCARD');
  assert.equal(p.name, 'Maja Berg');
  assert.equal(p.org, 'Firma AS, Salg');
  assert.deepEqual(p.phones, ['+47 900 00 000', '22 00 00 00']);
  assert.deepEqual(p.emails, ['maja@firma.no']);
  assert.equal(p.address, 'Storgata 1, Oslo, 0150, Norge');
  assert.equal(p.note, 'Hei, du');
});

test('a card with only N gets its name from it; several cards come out as several; junk gives nothing', () => {
  const list = parseVcf('BEGIN:VCARD\nN:Hansen;Ola;;;\nEND:VCARD\nBEGIN:VCARD\nFN:Kari\nEND:VCARD\nBEGIN:VCARD\nEND:VCARD');
  assert.deepEqual(list.map((c) => c.name), ['Ola Hansen', 'Kari']);
  assert.deepEqual(parseVcf('not a card'), []);
});

test('a date that cannot exist is no date at all', () => {
  assert.equal(parseIcs('BEGIN:VEVENT\nSUMMARY:X\nDTSTART:20261340T110000Z\nEND:VEVENT')[0].start, null);
  assert.equal(parseIcs('BEGIN:VEVENT\nSUMMARY:X\nDTSTART:20261220T990000Z\nEND:VEVENT')[0].start, null);
  assert.equal(describeWhen({ start: null, end: null }), '');
});
