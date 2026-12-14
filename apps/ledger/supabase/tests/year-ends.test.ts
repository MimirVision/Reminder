// Årsoppgjør in the database: one row per client and year, private to its workspace, removed with the client.
import { beforeAll, describe, expect, it } from 'vitest';
import { A, B, ledgerDb, rejects } from './db';

describe('Year-ends', () => {
  let t: Awaited<ReturnType<typeof ledgerDb>>;
  let ws: string, client: string;
  beforeAll(async () => {
    t = await ledgerDb();
    await t.as(A, async () => {
      ws = (await t.one<{ id: string }>(`select (public.ledger_my_workspace()).id`)).id;
      client = (await t.one<{ id: string }>(`insert into ledger_clients (workspace_id, name) values ($1, 'Fjordlys Bakeri AS') returning id`, [ws])).id;
    });
  });

  it('reports schema version 7 or later', async () => {
    await t.as(A, async () => {
      expect(Number((await t.one<{ v: number }>(`select public.ledger_schema_version() v`)).v)).toBeGreaterThanOrEqual(7);
    });
  });

  it('keeps one row per client and year, updated in place', async () => {
    await t.as(A, async () => {
      const up = `insert into ledger_year_ends (workspace_id, client_id, year, data) values ($1, $2, 2026, $3)
        on conflict (workspace_id, client_id, year) do update set data = excluded.data returning id, updated_at`;
      const a = await t.one<{ id: string }>(up, [ws, client, { inScope: true }]);
      const b = await t.one<{ id: string }>(up, [ws, client, { inScope: false, notes: 'Husk varetelling' }]);
      expect(b.id).toBe(a.id);
      const rows = await t.all<{ data: { notes: string } }>(`select data from ledger_year_ends where client_id = $1`, [client]);
      expect(rows.map((r) => r.data.notes)).toEqual(['Husk varetelling']);
    });
  });

  it('refuses data that isn’t an object, or is too big, and years out of range', async () => {
    await t.as(A, async () => {
      await rejects(t.db.query(`insert into ledger_year_ends (workspace_id, client_id, year, data) values ($1, $2, 2025, '[1]')`, [ws, client]), /check constraint/);
      await rejects(t.db.query(`insert into ledger_year_ends (workspace_id, client_id, year, data) values ($1, $2, 2025, $3)`, [ws, client, { notes: 'x'.repeat(200_001) }]), /check constraint/);
      await rejects(t.db.query(`insert into ledger_year_ends (workspace_id, client_id, year) values ($1, $2, 1999)`, [ws, client]), /check constraint/);
    });
  });

  it('is private to its workspace, and a client from another workspace can’t be used', async () => {
    await t.as(B, async () => {
      const other = (await t.one<{ id: string }>(`select (public.ledger_my_workspace()).id`)).id;
      expect(await t.all(`select * from ledger_year_ends`)).toEqual([]);
      await rejects(t.db.query(`insert into ledger_year_ends (workspace_id, client_id, year) values ($1, $2, 2026)`, [other, client]), /foreign key|violates/);
      await rejects(t.db.query(`insert into ledger_year_ends (workspace_id, client_id, year) values ($1, $2, 2027)`, [ws, client]), /row-level security/);
      const n = await t.all(`update ledger_year_ends set data = '{}' returning id`);
      expect(n).toEqual([]);
    });
    await t.as(null, async () => {
      await rejects(t.db.query(`select * from ledger_year_ends`), /permission denied/);
    });
  });

  it('goes with its client, and with an erased workspace', async () => {
    await t.as(A, async () => {
      const c = (await t.one<{ id: string }>(`insert into ledger_clients (workspace_id, name) values ($1, 'Kortvarig AS') returning id`, [ws])).id;
      await t.db.query(`insert into ledger_year_ends (workspace_id, client_id, year) values ($1, $2, 2026)`, [ws, c]);
      await t.db.query(`delete from ledger_clients where id = $1`, [c]);
      expect(await t.all(`select * from ledger_year_ends where client_id = $1`, [c])).toEqual([]);
      await t.db.query(`select public.ledger_erase_workspace($1)`, [ws]);
      expect(await t.all(`select * from ledger_year_ends`)).toEqual([]);
    });
  });
});
