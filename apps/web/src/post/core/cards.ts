// Calendar invitations (.ics) and contact cards (.vcf), read well enough to show what they are about before saving them: a meeting's title, when and
// where, a person's name, phone and address. Nothing here talks to a calendar; saving is the phone's job (the share sheet), as for any file.

export interface IcsEvent {
  title: string;
  /** Start and end as written, and whether the time is a clock time of this phone's zone (UTC ones are converted), a date only, or a clock time in another zone. */
  start: IcsTime | null;
  end: IcsTime | null;
  location: string;
  organizer: string;
  attendees: number;
  description: string;
  /** From METHOD: a request, a reply, or "CANCEL". */
  method: string;
  /** STATUS:CANCELLED on the event itself. */
  cancelled: boolean;
  url: string;
}
export interface IcsTime { date: Date; allDay: boolean; zone: string | null; /** Wall-clock time as written, when the zone is not UTC. */ wall: { y: number; m: number; d: number; h: number; min: number } }

/** Lines of a calendar or contact file: folded lines (a line that goes on with a space at the start of the next) joined. */
function unfold(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && out.length) out[out.length - 1] += raw.slice(1);
    else out.push(raw);
  }
  return out;
}

interface Prop { name: string; params: Record<string, string>; value: string }

function parseLine(line: string): Prop | null {
  // NAME;PARAM=value;PARAM="va:lue":the value (a colon inside quotes belongs to the parameter)
  let q = false, split = -1;
  for (let i = 0; i < line.length; i++) { const ch = line[i]; if (ch === '"') q = !q; else if (ch === ':' && !q) { split = i; break; } }
  if (split < 1) return null;
  const head = line.slice(0, split);
  const parts = head.split(';');
  const params: Record<string, string> = {};
  for (const p of parts.slice(1)) { const eq = p.indexOf('='); if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, ''); }
  return { name: parts[0].toUpperCase(), params, value: line.slice(split + 1) };
}

const unescapeText = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

function parseTime(p: Prop): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || Number(m[4] ?? 0) > 24 || Number(m[5] ?? 0) > 59) return null;
  const allDay = m[4] === undefined || p.params.VALUE === 'DATE';
  const h = Number(m[4] ?? 0), min = Number(m[5] ?? 0), sec = Number(m[6] ?? 0);
  const wall = { y, m: mo, d, h, min };
  if (Number.isNaN(new Date(y, mo - 1, d, h, min, sec).getTime())) return null;
  if (m[7]) return { date: new Date(Date.UTC(y, mo - 1, d, h, min, sec)), allDay: false, zone: 'UTC', wall };
  // A clock time with a zone name, or none ("floating"): shown as written, with the zone's name, never moved by guesswork.
  return { date: new Date(y, mo - 1, d, h, min, sec), allDay, zone: allDay ? null : (p.params.TZID ?? null), wall };
}

/** The events in a .ics file (a calendar invitation usually holds one). */
export function parseIcs(text: string): IcsEvent[] {
  const lines = unfold(text);
  const events: IcsEvent[] = [];
  let method = '';
  let cur: Partial<IcsEvent> & { props?: Prop[] } | null = null;
  let depth = 0; // nested components inside an event (an alarm) are not part of it
  for (const line of lines) {
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'METHOD' && !cur) method = p.value.trim().toUpperCase();
    if (p.name === 'BEGIN') {
      if (p.value.toUpperCase() === 'VEVENT' && !cur) { cur = { title: '', start: null, end: null, location: '', organizer: '', attendees: 0, description: '', method, cancelled: false, url: '' }; depth = 0; }
      else if (cur) depth++;
      continue;
    }
    if (p.name === 'END') {
      if (cur && depth > 0) { depth--; continue; }
      if (cur && p.value.toUpperCase() === 'VEVENT') { events.push(cur as IcsEvent); cur = null; }
      continue;
    }
    if (!cur || depth > 0) continue;
    switch (p.name) {
      case 'SUMMARY': cur.title = unescapeText(p.value); break;
      case 'DTSTART': cur.start = parseTime(p); break;
      case 'DTEND': cur.end = parseTime(p); break;
      case 'LOCATION': cur.location = unescapeText(p.value); break;
      case 'DESCRIPTION': cur.description = unescapeText(p.value).slice(0, 1500); break;
      case 'ORGANIZER': cur.organizer = (p.params.CN ?? p.value.replace(/^mailto:/i, '')).trim(); break;
      case 'ATTENDEE': cur.attendees = (cur.attendees ?? 0) + 1; break;
      case 'STATUS': cur.cancelled = p.value.trim().toUpperCase() === 'CANCELLED'; break;
      case 'URL': cur.url = p.value.trim(); break;
    }
  }
  for (const e of events) if (e.method === 'CANCEL') e.cancelled = true;
  return events.filter((e) => e.title || e.start);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Thursday 20 December 2026, 10:00 to 11:00" or "Monday 7 to Wednesday 9 March 2027" (all day), in the reader's language. */
export function describeWhen(e: Pick<IcsEvent, 'start' | 'end'>, locale = 'en-GB'): string {
  const s = e.start;
  if (!s) return '';
  const day = (t: IcsTime) => {
    const d = t.zone && t.zone !== 'UTC' ? new Date(t.wall.y, t.wall.m - 1, t.wall.d) : t.date;
    return d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  const clock = (t: IcsTime) => (t.zone && t.zone !== 'UTC' ? `${pad(t.wall.h)}:${pad(t.wall.min)}` : t.date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }));
  const zone = s.zone && s.zone !== 'UTC' ? ` (${s.zone})` : '';
  const en = e.end;
  if (s.allDay) {
    // an all-day event ends the day before its end date
    if (!en) return day(s);
    const last = new Date(en.date.getFullYear(), en.date.getMonth(), en.date.getDate() - 1);
    const first = new Date(s.date.getFullYear(), s.date.getMonth(), s.date.getDate());
    if (last.getTime() <= first.getTime()) return day(s);
    return `${day(s)} to ${last.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`;
  }
  if (!en) return `${day(s)}, ${clock(s)}${zone}`;
  const sameDay = day(s) === day(en);
  return sameDay ? `${day(s)}, ${clock(s)} to ${clock(en)}${zone}` : `${day(s)}, ${clock(s)} to ${day(en)}, ${clock(en)}${zone}`;
}

// ---- contact cards ----------------------------------------------------------------------------------------------------------------------

export interface VCard { name: string; org: string; title: string; phones: string[]; emails: string[]; address: string; note: string }

/** The people in a .vcf file. */
export function parseVcf(text: string): VCard[] {
  const out: VCard[] = [];
  let cur: VCard | null = null;
  for (const line of unfold(text)) {
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'BEGIN' && p.value.toUpperCase() === 'VCARD') { cur = { name: '', org: '', title: '', phones: [], emails: [], address: '', note: '' }; continue; }
    if (p.name === 'END' && p.value.toUpperCase() === 'VCARD') { if (cur && (cur.name || cur.phones.length || cur.emails.length)) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    const v = unescapeText(p.value);
    switch (p.name) {
      case 'FN': cur.name = v; break;
      case 'N': if (!cur.name) cur.name = v.split(';').map((x) => x.trim()).filter(Boolean).reverse().join(' '); break;
      case 'ORG': cur.org = v.split(';').filter(Boolean).join(', '); break;
      case 'TITLE': cur.title = v; break;
      case 'TEL': if (v && cur.phones.length < 6) cur.phones.push(v); break;
      case 'EMAIL': if (v && cur.emails.length < 6) cur.emails.push(v); break;
      case 'ADR': if (!cur.address) cur.address = v.split(';').map((x) => x.trim()).filter(Boolean).join(', '); break;
      case 'NOTE': cur.note = v.slice(0, 400); break;
    }
  }
  return out.slice(0, 20);
}
