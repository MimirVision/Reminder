// The year-end's words: the email asking a client for what the year-end needs, a draft protocol for the
// generalforsamling (or årsmøte), and the season as a spreadsheet. Plain text, so it reads the same everywhere.
// The protocol is a draft to adapt and check, never a finished legal document.

import { parts, type ISODate } from './dates';
import type { Lang } from './documentRequest';
import { formLabel, isLive, MILESTONES, type MilestoneKey, type MilestoneView, type RiskLevel, type YearEndData } from './yearEnd';

const nbDate = (d: ISODate) => new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
const enDate = (d: ISODate) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

/** The year-end document request, in the client's language. */
/** The documents as bullets; a longer list from several areas under a heading for each, so it is easier to work through. */
export function docBullets(docs: (string | { text: string; group: string })[]): string {
  const items = docs.map((d) => (typeof d === 'string' ? { text: d, group: '' } : d));
  const groups = [...new Set(items.map((d) => d.group))];
  if (items.length <= 6 || groups.length < 2) return items.map((d) => `• ${d.text}`).join('\n');
  return groups.map((g) => [`${g || 'Annet'}:`, ...items.filter((d) => d.group === g).map((d) => `• ${d.text}`)].join('\n')).join('\n\n');
}

export function yearEndRequestEmail(o: {
  lang: Lang; client: { name: string; contactName: string }; year: number; docs: (string | { text: string; group: string })[]; by: ISODate; sender: string; again: boolean;
}) {
  const first = o.client.contactName.trim().split(/\s+/)[0];
  const list = docBullets(o.docs);
  if (o.lang === 'nb') {
    return {
      subject: `${o.again ? 'Påminnelse: ' : ''}Årsoppgjøret for ${o.year} – ${o.client.name}`,
      body: [
        `Hei${first ? ` ${first}` : ''}!`, '',
        o.again
          ? `Vi har ennå ikke mottatt alt vi trenger til årsoppgjøret for ${o.year}. Det som mangler er:`
          : `Nå nærmer det seg årsoppgjøret for ${o.year}. For at vi skal kunne avslutte regnskapet i god tid, trenger vi følgende fra dere:`,
        '', list, '',
        `Vi setter pris på å få dette innen ${nbDate(o.by)}. Har dere spørsmål, eller er det noe som ikke er relevant for dere, er det bare å si fra.`, '',
        'Med vennlig hilsen', o.sender,
      ].join('\n').trimEnd(),
    };
  }
  return {
    subject: `${o.again ? 'Reminder: ' : ''}Year-end ${o.year} – ${o.client.name}`,
    body: [
      `Hi${first ? ` ${first}` : ''},`, '',
      o.again
        ? `We still haven’t received everything we need for the ${o.year} year-end. What’s missing is:`
        : `The ${o.year} year-end is coming up. So that we can close the accounts in good time, we need the following from you:`,
      '', list, '',
      `It would help to have these by ${enDate(o.by)}. If you have questions, or something doesn’t apply to you, just let us know.`, '',
      'Kind regards', o.sender,
    ].join('\n').trimEnd(),
  };
}

/**
 * A draft protocol for the ordinary generalforsamling (AS) or årsmøte (SA) that approves the year's accounts.
 * Marked as a draft: the articles of association, the shareholders and the board decide what it must say.
 */
export function gfProtocol(o: {
  name: string; form: 'AS' | 'SA'; year: number; date: ISODate | null; place: string; chair: string; dividend: string;
  withoutMeeting: boolean; audited: boolean;
}): string {
  const meeting = o.form === 'SA' ? 'årsmøte' : 'ordinær generalforsamling';
  const body = o.form === 'SA' ? 'årsmøtet' : 'generalforsamlingen';
  const Body = body[0].toUpperCase() + body.slice(1);
  const when = o.date ? nbDate(o.date) : '[dato]';
  const chair = o.chair.trim() || '[navn]';
  const owners = o.form === 'SA' ? 'medlemmer' : 'aksjeeiere';
  let n = 0;
  const item = (title: string, text: string) => [`Sak ${++n}: ${title}`, text, ''];
  return [
    'UTKAST – tilpass og kontroller mot lovverket og vedtektene før bruk.', '',
    `PROTOKOLL FRA ${meeting.toUpperCase()} I ${o.name.toUpperCase()}`, '',
    o.withoutMeeting
      ? `${Body} er avholdt uten møte. Alle ${owners} har fått anledning til å uttale seg om sakene nedenfor, og beslutningene er truffet skriftlig ${when}.`
      : `${Body} ble avholdt ${when}${o.place.trim() ? ` i ${o.place.trim()}` : ''}. Møtet ble åpnet av ${chair}, som tok opp fortegnelse over møtende ${owners}${o.form === 'AS' ? ' og fullmakter' : ''}.`,
    '',
    ...(o.withoutMeeting ? [] : item('Valg av møteleder og én person til å undertegne protokollen sammen med møteleder', `${chair} ble valgt til møteleder. [Navn] ble valgt til å undertegne protokollen sammen med møteleder.`)),
    ...(o.withoutMeeting ? [] : item('Godkjenning av innkalling og dagsorden', 'Innkalling og dagsorden ble godkjent.')),
    ...item(`Godkjenning av årsregnskapet for ${o.year}`, `${Body} godkjente årsregnskapet for ${o.year}${o.audited ? ', og tok revisjonsberetningen til etterretning' : ''}.`),
    ...item('Disponering av årsresultatet', o.dividend.trim() ? `${Body} vedtok utbytte på ${o.dividend.trim()}. Årsresultatet disponeres i samsvar med dette.` : 'Årsresultatet disponeres som foreslått av styret.'),
    ...(o.audited ? item('Godkjenning av revisors godtgjørelse', 'Revisors godtgjørelse ble godkjent i samsvar med fremlagt regning.') : []),
    'Det forelå ingen flere saker.', '', '',
    o.withoutMeeting ? `${'_'.repeat(28)}\n${chair}` : `${'_'.repeat(28)}          ${'_'.repeat(28)}\n${chair.padEnd(28)}          [Navn]\nMøteleder                               Medundertegner`,
  ].join('\n');
}

const STATE_LABEL = { todo: 'Ikke startet', doing: 'Pågår', done: 'Ferdig', na: 'Ikke aktuelt' } as const;
const RISK_LABEL: Record<RiskLevel, string> = { ok: 'I rute', watch: 'Følg med', late: 'Forsinket' };
const cell = (v: unknown) => {
  const s = String(v ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const day = (d: ISODate | null | undefined) => {
  if (!d) return '';
  const [y, m, dd] = parts(d);
  return `${String(dd).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
};

/** The season as a spreadsheet (semicolons and a BOM, so Excel in Norway opens it as columns). */
export function seasonCsv(rows: {
  name: string; data: YearEndData; views: MilestoneView[]; risk: RiskLevel; docs: { received: number; total: number };
}[]): string {
  const keys: MilestoneKey[] = MILESTONES.map((m) => m.key);
  const head = ['Klient', 'Selskapsform', 'Status', 'Fremdrift', ...MILESTONES.flatMap((m) => [m.short, `${m.short} frist`]), 'Planlagt uke', 'Timer', 'Dokumenter mottatt', 'GF-dato', 'Notater'];
  const lines = rows.map((r) => {
    const by = new Map(r.views.map((v) => [v.key, v]));
    const live = r.views.filter((v) => v.state !== 'na');
    return [
      r.name, formLabel(r.data.profile.form), RISK_LABEL[r.risk], `${live.filter((v) => v.state === 'done').length}/${live.length}`,
      ...keys.flatMap((k) => {
        const v = by.get(k);
        if (!v) return ['', ''];
        const label = v.state === 'done' && v.doneOn ? `${STATE_LABEL.done} ${day(v.doneOn)}` : v.overdue ? `${STATE_LABEL[v.state]} (forfalt)` : STATE_LABEL[v.state];
        return [label, isLive(v.state) || v.state === 'done' ? day(v.due.date) : ''];
      }),
      day(r.data.plannedWeek), r.data.estHours ?? '', r.docs.total ? `${r.docs.received}/${r.docs.total}` : '', day(r.data.gfDate), r.data.notes.replace(/\s+/g, ' ').trim(),
    ].map(cell).join(';');
  });
  return '﻿' + [head.map(cell).join(';'), ...lines].join('\r\n');
}
