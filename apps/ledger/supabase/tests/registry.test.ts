// Enhetsregisteret on clients: an org number in the right shape, a small json copy of the register, both private.
import { beforeAll, describe, expect, it } from 'vitest';
import { A, B, ledgerDb, rejects } from './db';

describe('Client registry', () => {
  let t: Awaited<ReturnType<typeof ledgerDb>>;
  let ws: string, client: string;
  beforeAll(async () => {
    t = await ledgerDb();
    await t.as(A, async () => {
      ws = (await t.one<{ id: string }>(`select (public.ledger_my_workspace()).id`)).id;
      client = (await t.one<{ id: string }>(`insert into ledger_clients (workspace_id, name) values ($1, 'Nordvik Snekkeri AS') returning id`, [ws])).id;
    });
  });

  it('reports schema version 8', async () => {
    await t.as(A, async () => {
      expect(Number((await t.one<{ v: number }>(`select public.ledger_schema_version() v`)).v)).toBe(8);
    });
  });

  it('keeps an org number and a copy of the register', async () => {
    await t.as(A, async () => {
      await t.db.query(`update ledger_clients set org_number = '812345672', registry = $2 where id = $1`, [client, { name: 'NORDVIK SNEKKERI AS', lastAccounts: 2025 }]);
      const row = await t.one<{ org_number: string; registry: { lastAccounts: number } }>(`select org_number, registry from ledger_clients where id = $1`, [client]);
      expect(row.org_number).toBe('812345672');
      expect(row.registry.lastAccounts).toBe(2025);
    });
  });

  it('refuses a malformed number and an oversized or non-object copy', async () => {
    await t.as(A, async () => {
      await rejects(t.db.query(`update ledger_clients set org_number = '812 345 672' where id = $1`, [client]), /check constraint/);
      await rejects(t.db.query(`update ledger_clients set org_number = '12345678' where id = $1`, [client]), /check constraint/);
      await rejects(t.db.query(`update ledger_clients set registry = '[1]' where id = $1`, [client]), /check constraint/);
      await rejects(t.db.query(`update ledger_clients set registry = $2 where id = $1`, [client, { name: 'x'.repeat(10_001) }]), /check constraint/);
    });
  });

  it('logs a new number as an edit, but not a refreshed copy', async () => {
    await t.as(A, async () => {
      const count = async () => Number((await t.one<{ n: number }>(`select count(*) n from ledger_activity where entity_id = $1 and action = 'edited'`, [client])).n);
      const before = await count();
      await t.db.query(`update ledger_clients set registry = $2 where id = $1`, [client, { name: 'NORDVIK SNEKKERI AS', lastAccounts: 2026 }]);
      expect(await count()).toBe(before);
      await t.db.query(`update ledger_clients set org_number = null where id = $1`, [client]);
      expect(await count()).toBe(before + 1);
    });
  });

  it('is private to its workspace', async () => {
    await t.as(B, async () => {
      expect(await t.all(`select org_number from ledger_clients`)).toEqual([]);
      expect(await t.all(`update ledger_clients set org_number = '812345672' returning id`)).toEqual([]);
    });
  });
});
