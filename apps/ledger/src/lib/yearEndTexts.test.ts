import { describe, expect, it } from 'vitest';
import { milestoneViews, newYearEnd, type YearEndProfile } from './yearEnd';
import { docBullets, gfProtocol, seasonCsv, yearEndRequestEmail } from './yearEndTexts';

const AS: YearEndProfile = { form: 'AS', audited: false, employees: false, vat: true, inventory: false, projects: false, car: false };

describe('year-end request email', () => {
  it('asks in Norwegian, and says so when it is a reminder', () => {
    const m = yearEndRequestEmail({ lang: 'nb', client: { name: 'Fjordlys AS', contactName: 'Kari Nordmann' }, year: 2026, docs: ['Kontoutskrifter'], by: '2027-01-15', sender: 'Regnskap', again: false });
    expect(m.subject).toBe('Årsoppgjøret for 2026 – Fjordlys AS');
    expect(m.body).toContain('Hei Kari!');
    expect(m.body).toContain('• Kontoutskrifter');
    expect(m.body).toContain('15. januar 2027');
    expect(m.body.endsWith('Regnskap')).toBe(true);
    const again = yearEndRequestEmail({ lang: 'en', client: { name: 'Fjordlys AS', contactName: '' }, year: 2026, docs: ['Bank'], by: '2027-01-15', sender: '', again: true });
    expect(again.subject).toBe('Reminder: Year-end 2026 – Fjordlys AS');
    expect(again.body.startsWith('Hi,')).toBe(true);
    expect(again.body.endsWith('Kind regards')).toBe(true);
  });
});

describe('the document list in an email', () => {
  it('is a plain list when short, and under headings when long and from several areas', () => {
    expect(docBullets(['A', 'B'])).toBe('• A\n• B');
    const many = ['a', 'b', 'c', 'd'].map((t) => ({ text: t, group: 'Bank og kontanter' })).concat(['e', 'f', 'g'].map((t) => ({ text: t, group: 'Lønn og A-melding' })));
    expect(docBullets(many)).toBe('Bank og kontanter:\n• a\n• b\n• c\n• d\n\nLønn og A-melding:\n• e\n• f\n• g');
  });
});

describe('GF protocol', () => {
  it('drafts a meeting with the year’s items', () => {
    const p = gfProtocol({ name: 'Fjordlys AS', form: 'AS', year: 2026, date: '2027-06-10', place: 'Bergen', chair: 'Kari Nordmann', dividend: 'NOK 200 000', withoutMeeting: false, audited: true });
    expect(p.startsWith('UTKAST')).toBe(true);
    expect(p).toContain('PROTOKOLL FRA ORDINÆR GENERALFORSAMLING I FJORDLYS AS');
    expect(p).toContain('10. juni 2027 i Bergen');
    expect(p).toContain('Sak 3: Godkjenning av årsregnskapet for 2026');
    expect(p).toContain('vedtok utbytte på NOK 200 000');
    expect(p).toContain('Sak 5: Godkjenning av revisors godtgjørelse');
  });

  it('drafts a decision without a meeting, and an årsmøte', () => {
    const p = gfProtocol({ name: 'Furulund SA', form: 'SA', year: 2026, date: null, place: '', chair: '', dividend: '', withoutMeeting: true, audited: false });
    expect(p).toContain('PROTOKOLL FRA ÅRSMØTE I FURULUND SA');
    expect(p).toContain('Årsmøtet er avholdt uten møte');
    expect(p).toContain('Sak 1: Godkjenning av årsregnskapet for 2026');
    expect(p).toContain('som foreslått av styret');
    expect(p).not.toContain('Sak 3');
  });
});

describe('season spreadsheet', () => {
  it('writes one row per client with each step', () => {
    const data = { ...newYearEnd(AS), plannedWeek: '2027-01-18', notes: 'Ring "Per";\nom lager' };
    data.milestones = { shareholders: { state: 'done', on: '2027-01-20' } };
    const views = milestoneViews({ year: 2026, today: '2027-02-03', data, tasks: new Map(), docs: [] });
    const csv = seasonCsv([{ name: 'Fjordlys AS', data, views, risk: 'watch', docs: { received: 3, total: 5 } }]);
    expect(csv.startsWith('﻿Klient;Selskapsform;Status;Fremdrift;Dokumenter;Dokumenter frist;Lønn')).toBe(true);
    const row = csv.split('\r\n')[1];
    expect(row.startsWith('Fjordlys AS;AS;Følg med;1/8;Ikke startet (forfalt);31.01.2027;;;Ferdig 20.01.2027;01.02.2027')).toBe(true);
    expect(row).toContain(';18.01.2027;10;3/5;;"Ring ""Per""; om lager"');
  });
});
