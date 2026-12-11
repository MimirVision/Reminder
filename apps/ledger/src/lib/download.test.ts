import { describe, expect, it } from 'vitest';
import { safeFileName } from './download';

describe('safeFileName', () => {
  it('spells out Norwegian letters and drops other accents', () => {
    expect(safeFileName('Årsoppgjør 2026.csv')).toBe('Arsoppgjor 2026.csv');
    expect(safeFileName('Protokoll Mørkved Bakeri AS 2026.txt')).toBe('Protokoll Morkved Bakeri AS 2026.txt');
    expect(safeFileName('Ærlig Café.txt')).toBe('Aerlig Cafe.txt');
  });
  it('keeps plain names and replaces characters a file name can’t hold', () => {
    expect(safeFileName('ledger-backup-2026-12-11.json')).toBe('ledger-backup-2026-12-11.json');
    expect(safeFileName('Hagen & Lie: A/S.txt')).toBe('Hagen & Lie- A-S.txt');
    expect(safeFileName('')).toBe('download');
  });
});
