// Runs the migration in an in-process Postgres (PGlite) with minimal Supabase stubs and
// checks that household isolation actually holds.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import http from 'node:http';
import remind from '../../apps/web/netlify/functions/remind.mjs';
import { buildPost, buildSetup, UPGRADE_AFTER } from '../build-setup.mjs';

const db = new PGlite();

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select string_to_array(name, '/') $$;
  create publication supabase_realtime;
  grant usage on schema auth, storage to authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
`);
const MIGRATIONS = ['0001_init.sql', '0002_capture_keys.sql', '0003_maintenance.sql', '0004_suggestions.sql', '0005_hardening.sql', '0006_facts_and_custom_tasks.sql', '0007_feed_keys.sql', '0008_due_dates_and_addresses.sql', '0009_repeat_pushes_recap.sql', '0010_ai_limits_and_account_delete.sql', '0011_assignee_and_pin.sql', '0012_due_pushes.sql', '0013_todo_details.sql', '0014_tags_and_order.sql', '0015_duration_and_travel.sql', '0016_post_alerts.sql', '0017_post_sessions.sql', '0018_post_setup.sql', '0019_place_trigger.sql', '0020_condition_items.sql', '0021_weather_rules.sql', '0022_house_register.sql', '0023_weather_places.sql', '0024_weather_todos.sql', '0025_beredskap.sql', '0026_quiet_places.sql'];
const runMigration = (f) => db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
for (const f of MIGRATIONS) await runMigration(f);
// upgrade.sql is pasted again by hand after every update, so every migration it contains (0006 on) must survive a second run.
for (const f of MIGRATIONS.slice(5)) {
  try { await runMigration(f); } catch (e) { assert.fail(`${f} is not safe to run twice: ${e.message}`); }
}
await db.exec(`alter table storage.objects enable row level security;`).catch(() => {});

const A = '11111111-1111-1111-1111-111111111111'; // you
const B = '22222222-2222-2222-2222-222222222222'; // spouse
const C = '33333333-3333-3333-3333-333333333333'; // stranger
await db.exec(`insert into auth.users values ('${A}'), ('${B}'), ('${C}')`);

async function as(uid, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false)`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`); }
}
const rejects = async (fn, re) => { try { await fn(); } catch (e) { assert.match(String(e.message), re); return; } assert.fail('expected rejection'); };

let hid, code;
await as(A, async () => {
  hid = (await db.query(`select public.create_household('Home', 'Andreas') as id`)).rows[0].id;
  code = (await db.query(`select invite_code from households where id = $1`, [hid])).rows[0].invite_code;
  await db.query(`insert into memories (household_id, body) values ($1, 'buy paracetamol')`, [hid]);
  await db.query(`insert into places (household_id, name, kind, category) values ($1, 'Any pharmacy', 'category', 'pharmacy')`, [hid]);
});

await as(C, async () => {
  assert.equal((await db.query(`select * from memories`)).rows.length, 0, 'stranger sees no memories');
  assert.equal((await db.query(`select * from households`)).rows.length, 0, 'stranger sees no households');
  await rejects(() => db.query(`insert into memories (household_id, body) values ($1, 'x')`, [hid]), /row-level security/);
  await rejects(() => db.query(`insert into household_members (household_id, user_id) values ($1, $2)`, [hid, C]), /permission denied|row-level security/);
  assert.equal((await db.query(`select public.join_household('nope') as h`)).rows[0].h, null, 'unknown code returns null');
});

await as(B, async () => {
  await db.query(`select public.join_household($1, 'Wife')`, [code]);
  const m = await db.query(`select body from memories`);
  assert.deepEqual(m.rows.map((r) => r.body), ['buy paracetamol'], 'spouse sees shared memory');
  await db.query(`insert into memories (household_id, body) values ($1, 'milk')`, [hid]);
  await rejects(() => db.query(`insert into memories (household_id, body, author_id) values ($1, 'spoof', $2)`, [hid, A]), /row-level security/);
  await db.query(`update memories set status = 'done', done_at = now() where body = 'milk'`);
});

await as(A, async () => {
  const r = await db.query(`select body, status, updated_at is not null as touched from memories order by body`);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows.find((x) => x.body === 'milk').status, 'done', 'spouse update visible to owner');
});

await db.query(`insert into storage.objects (bucket_id, name) values ('media', '${hid}/m1/a.jpg')`);
await as(C, async () => {
  assert.equal((await db.query(`select * from storage.objects`)).rows.length, 0, 'stranger cannot see photos');
});
await as(A, async () => {
  assert.equal((await db.query(`select * from storage.objects`)).rows.length, 1, 'member sees photos');
});

// Capture keys: anonymous capture works with a valid key only, lands in the right household as the key's owner.
let key;
await as(A, async () => {
  key = (await db.query(`select public.create_capture_key($1, 'iPhone Shortcut') as k`, [hid])).rows[0].k;
  assert.match(key, /^hm_[0-9a-f]{64}$/);
  const stored = (await db.query(`select key_hash from capture_keys`)).rows[0].key_hash;
  assert.ok(!Buffer.from(stored).toString('utf8').includes(key), 'plaintext key is not stored');
});
await as(C, async () => {
  await rejects(() => db.query(`select public.create_capture_key($1)`, [hid]), /not a member/);
  assert.equal((await db.query(`select * from capture_keys`)).rows.length, 0, 'stranger cannot list keys');
});
await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
await db.query(`select public.capture_memory($1, '  remember the gutters  ', 59.91, 10.75)`, [key]);
await rejects(() => db.query(`select public.capture_memory('hm_wrong', 'x')`), /invalid capture key/);
await rejects(() => db.query(`select public.capture_memory($1, '   ')`, [key]), /empty memory/);
await rejects(() => db.query(`select * from memories`), /permission denied/);
await db.exec(`reset role`);
await as(B, async () => {
  const r = (await db.query(`select body, author_id, status, capture_lat from memories where body = 'remember the gutters'`)).rows;
  assert.equal(r.length, 1);
  assert.equal(r[0].author_id, A, 'attributed to key owner');
  assert.equal(r[0].status, 'inbox');
});
await as(A, async () => {
  await db.query(`delete from capture_keys`);
});
await db.exec(`set role anon`);
await rejects(() => db.query(`select public.capture_memory($1, 'after revoke')`, [key]), /invalid capture key/);
await db.exec(`reset role`);

// Maintenance: seeding, scheduling rules, completion, isolation.
const due = async (schedule, months, ws, we, from) =>
  (await db.query(`select next_due::text as d, due_until::text as u from next_maintenance_due($1, $2, $3, $4, $5::date)`, [schedule, months, ws, we, from])).rows[0];
assert.deepEqual(await due('interval', 6, null, null, '2026-08-31'), { d: '2027-02-28', u: null });
assert.deepEqual(await due('seasonal', null, 9, 10, '2026-09-20'), { d: '2027-09-01', u: '2027-10-31' }, 'done inside window: next year');
assert.deepEqual(await due('seasonal', null, 9, 10, '2026-07-15'), { d: '2027-09-01', u: '2027-10-31' }, 'done a bit early counts for this window');
assert.deepEqual(await due('seasonal', null, 9, 10, '2026-02-01'), { d: '2026-09-01', u: '2026-10-31' }, 'done long before: this year');
assert.deepEqual(await due('seasonal', null, 11, 2, '2026-12-05'), { d: '2027-11-01', u: '2028-02-29' }, 'window wrapping the new year');
const first = async (ws, we, today) => (await db.query(`select next_due::text as d, due_until::text as u from first_seasonal_due($1, $2, $3::date)`, [ws, we, today])).rows[0];
assert.deepEqual(await first(9, 10, '2026-09-30'), { d: '2026-09-01', u: '2026-10-31' }, 'inside window: due now');
assert.deepEqual(await first(9, 10, '2026-11-15'), { d: '2027-09-01', u: '2027-10-31' }, 'after window: next year');
assert.deepEqual(await first(11, 2, '2027-01-10'), { d: '2026-11-01', u: '2027-02-28' }, 'inside a window that started last year');

let seeded;
await as(A, async () => {
  seeded = (await db.query(`select seed_house_template($1, '{"has_garden": true, "has_heat_pump": true}', '2026-09-30') as n`, [hid])).rows[0].n;
  const again = (await db.query(`select seed_house_template($1, '{"has_garden": true, "has_heat_pump": true}', '2026-09-30') as n`, [hid])).rows[0].n;
  assert.equal(again, 0, 'seeding is idempotent');
  const keys = (await db.query(`select template_key from maintenance_tasks`)).rows.map((r) => r.template_key);
  assert.ok(keys.includes('gutters_autumn') && keys.includes('garden_autumn') && keys.includes('heat_pump_filters'));
  assert.ok(!keys.includes('septic') && !keys.includes('chimney'), 'optional groups stay off');
  assert.equal(keys.length, seeded);
  const g = (await db.query(`select next_due_at::text as d from maintenance_tasks where template_key = 'gutters_autumn'`)).rows[0];
  assert.equal(g.d, '2026-09-01', 'gutters due now (we are in the window)');
  const stagger = (await db.query(`select min(next_due_at)::text as a, max(next_due_at)::text as b from maintenance_tasks where schedule = 'interval'`)).rows[0];
  assert.ok(stagger.a >= '2026-10-07' && stagger.b <= '2026-11-25', `interval tasks are staggered: ${JSON.stringify(stagger)}`);
});
await as(C, async () => {
  await rejects(() => db.query(`select seed_house_template($1)`, [hid]), /not a member/);
  assert.equal((await db.query(`select * from maintenance_tasks`)).rows.length, 0);
});
await as(B, async () => {
  const id = (await db.query(`select id from maintenance_tasks where template_key = 'gutters_autumn'`)).rows[0].id;
  await db.query(`select complete_maintenance($1, '2026-09-30', 450, 'did the front only')`, [id]);
  const t = (await db.query(`select last_done_at::text as l, next_due_at::text as n, due_until::text as u from maintenance_tasks where id = $1`, [id])).rows[0];
  assert.deepEqual(t, { l: '2026-09-30', n: '2027-09-01', u: '2027-10-31' });
  const e = (await db.query(`select cost_nok::text as c, note, done_by from maintenance_events where task_id = $1`, [id])).rows;
  assert.equal(e.length, 1); assert.equal(e[0].c, '450.00'); assert.equal(e[0].done_by, B);
  await rejects(() => db.query(`insert into maintenance_events (task_id, household_id) values ($1, $2)`, [id, hid]), /permission denied|row-level security/);
});
await as(C, async () => {
  const id = (await db.query(`select id from maintenance_tasks limit 1`)).rows;
  assert.equal(id.length, 0);
  await rejects(() => db.query(`select complete_maintenance(gen_random_uuid())`), /not found/);
});

// Suggestions: members can store and clear a suggestion on a shared to-do; strangers cannot.
await as(B, async () => {
  const id = (await db.query(`select id from memories where body = 'milk'`)).rows[0].id;
  await db.query(`update memories set suggestion = '{"kind":"category","category":"grocery","label":"x","reason":"y","confidence":"high"}', suggested_at = now() where id = $1`, [id]);
  const r = (await db.query(`select suggestion->>'category' as c, suggested_at is not null as asked from memories where id = $1`, [id])).rows[0];
  assert.deepEqual(r, { c: 'grocery', asked: true });
});
await as(C, async () => {
  const n = (await db.query(`update memories set suggestion = null returning id`)).rows.length;
  assert.equal(n, 0, 'stranger cannot touch suggestions');
});

// Hardening: rotate invite code, throttled guessing, same-household integrity.
const D = '44444444-4444-4444-4444-444444444444';
await db.exec(`insert into auth.users values ('${D}')`);
await as(D, async () => {
  for (let i = 0; i < 10; i++) await db.query(`select public.join_household('guess${i}')`);
  await rejects(() => db.query(`select public.join_household('guess11')`), /too many attempts/);
  const real = (await db.query(`select invite_code from households where id = $1`, [hid])).rows.length;
  assert.equal(real, 0, 'outsider still cannot read households');
});
let newCode;
await as(A, async () => {
  newCode = (await db.query(`select public.rotate_invite_code($1) as c`, [hid])).rows[0].c;
  assert.match(newCode, /^[0-9a-f]{16}$/);
  assert.notEqual(code, newCode);
  const second = (await db.query(`select public.create_household('Other') as id`)).rows[0].id;
  assert.equal((await db.query(`select length(invite_code) as n from households where id = $1`, [second])).rows[0].n, 16, 'new households get long codes');
  const place = (await db.query(`select id from places where household_id = $1 limit 1`, [hid])).rows[0].id;
  await rejects(() => db.query(`insert into memories (household_id, body, place_id) values ($1, 'x', $2)`, [second, place]), /another household/);
  const mem = (await db.query(`select id from memories where household_id = $1 limit 1`, [hid])).rows[0].id;
  await rejects(() => db.query(`insert into media (memory_id, household_id, storage_path) values ($1, $2, 'p')`, [mem, second]), /another household/);
  await db.query(`insert into media (memory_id, household_id, storage_path) values ($1, $2, 'ok')`, [mem, hid]);
});
await as(C, async () => {
  await rejects(() => db.query(`select public.rotate_invite_code($1)`, [hid]), /not a member/);
});
await as(D, async () => {
  // the old attempts window is per hour; a fresh user with the rotated code would join, the old code no longer works
  await db.exec(`delete from join_attempts`).catch(() => {});
});

// Facts and custom tasks.
await as(B, async () => {
  await db.query(`insert into house_facts (household_id, title, value, category, surface_at) values ($1, 'Water shutoff', 'Under the kitchen sink, left valve', 'emergency', '{}')`, [hid]);
  await db.query(`insert into house_facts (household_id, title, value, category, surface_at) values ($1, 'Hallway bulbs', 'E27, 3000 K', 'appliance', '{hardware}')`, [hid]);
  await rejects(() => db.query(`insert into house_facts (household_id, title, created_by) values ($1, 'spoof', $2)`, [hid, A]), /row-level security/);
  const t1 = (await db.query(`select add_maintenance_task($1, 'Oil the terrace', null, 'interval', 12, null, null, null, '2026-09-30') as id`, [hid])).rows[0].id;
  const r1 = (await db.query(`select next_due_at::text as d, due_until from maintenance_tasks where id = $1`, [t1])).rows[0];
  assert.equal(r1.d, '2027-09-30', 'interval starts from today when never done');
  const t2 = (await db.query(`select add_maintenance_task($1, 'Sweep the roof', null, 'interval', 6, null, null, '2026-06-01', '2026-09-30') as id`, [hid])).rows[0].id;
  assert.equal((await db.query(`select next_due_at::text as d from maintenance_tasks where id = $1`, [t2])).rows[0].d, '2026-12-01', 'uses last done date');
  const t3 = (await db.query(`select add_maintenance_task($1, 'Paint the fence', 'two coats', 'seasonal', null, 5, 6, null, '2026-09-30') as id`, [hid])).rows[0].id;
  assert.deepEqual((await db.query(`select next_due_at::text as d, due_until::text as u from maintenance_tasks where id = $1`, [t3])).rows[0], { d: '2027-05-01', u: '2027-06-30' });
  await rejects(() => db.query(`select add_maintenance_task($1, '  ', null, 'interval', 3)`, [hid]), /title required/);
  await rejects(() => db.query(`select add_maintenance_task($1, 'x', null, 'seasonal')`, [hid]), /season required/);
});
await as(A, async () => {
  assert.equal((await db.query(`select * from house_facts`)).rows.length, 2, 'facts are shared in the household');
  const up = await db.query(`update house_facts set value = 'Under the sink, right valve' where title = 'Water shutoff' returning id`);
  assert.equal(up.rows.length, 1, 'the other partner can edit a shared fact');
});
await as(C, async () => {
  assert.equal((await db.query(`select * from house_facts`)).rows.length, 0);
  await rejects(() => db.query(`select add_maintenance_task($1, 'x', null, 'interval', 3)`, [hid]), /not a member/);
});

// Reminder keys: read-only feed for Shortcuts / Calendar links.
let fkey;
await as(A, async () => {
  fkey = (await db.query(`select public.create_feed_key($1, 'iPhone') as k`, [hid])).rows[0].k;
  assert.match(fkey, /^hmr_[0-9a-f]{64}$/);
  const stored = (await db.query(`select key_hash from feed_keys`)).rows[0].key_hash;
  assert.ok(!Buffer.from(stored).toString('utf8').includes(fkey), 'plaintext key is not stored');
});
await as(C, async () => {
  await rejects(() => db.query(`select public.create_feed_key($1)`, [hid]), /not a member/);
  assert.equal((await db.query(`select * from feed_keys`)).rows.length, 0, 'stranger cannot list keys');
});
await as(B, async () => {
  assert.equal((await db.query(`select * from feed_keys`)).rows.length, 0, 'keys are private to whoever made them');
});
await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
const feed = (await db.query(`select public.reminder_feed($1) as f`, [fkey])).rows[0].f;
assert.equal(feed.household, 'Home');
assert.ok(feed.places.length >= 1 && feed.places.every((p) => p.id && p.name));
assert.ok(feed.todos.length >= 1 && feed.todos.every((x) => ['id', 'body', 'place_id', 'created_at'].every((k) => k in x)));
assert.ok(feed.todos.every((x) => x.body !== 'milk'), 'done to-dos are not in the feed');
assert.ok(feed.tasks.length >= 3 && feed.tasks.every((x) => x.title && x.next_due_at));
assert.deepEqual(feed.facts.map((f) => f.title), ['Hallway bulbs'], 'only facts tagged for a shop; the emergency card stays private');
assert.equal(feed.todos.some((x) => 'author_id' in x), false, 'no authors in the feed');
assert.equal((await db.query(`select public.reminder_feed('hmr_wrong') as f`)).rows[0].f, null, 'unknown key -> null');
assert.equal((await db.query(`select public.reminder_feed(null) as f`)).rows[0].f, null);
await rejects(() => db.query(`select * from memories`), /permission denied/);
await rejects(() => db.query(`select * from feed_keys`), /permission denied/);
await db.exec(`reset role`);
await as(A, async () => {
  assert.notEqual((await db.query(`select last_used_at from feed_keys`)).rows[0].last_used_at, null, 'use is recorded');
  await db.query(`delete from feed_keys`);
});
await db.exec(`set role anon`);
assert.equal((await db.query(`select public.reminder_feed($1) as f`, [fkey])).rows[0].f, null, 'revoked key -> null');
await db.exec(`reset role`);

// End to end: real SQL feed -> the Netlify function -> notification text and calendar file.
{
  let key2, pharmacyId, ikeaId;
  await as(A, async () => {
    key2 = (await db.query(`select public.create_feed_key($1, 'e2e') as k`, [hid])).rows[0].k;
    pharmacyId = (await db.query(`select id from places where category = 'pharmacy' limit 1`)).rows[0].id;
    ikeaId = (await db.query(`insert into places (household_id, name, kind, category, lat, lon, radius_m) values ($1, 'IKEA Furuset', 'fixed', 'hardware', 59.93, 10.9, 300) returning id`, [hid])).rows[0].id;
    await db.query(`insert into memories (household_id, body, status, place_id) values ($1, 'Buy plasters', 'active', $2)`, [hid, pharmacyId]);
    await db.query(`insert into memories (household_id, body, status, place_id) values ($1, 'Bookshelf' || chr(10) || 'white', 'active', $2)`, [hid, ikeaId]);
  });
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.method === 'POST' && req.url === '/rest/v1/rpc/reminder_feed') {
      await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
      const r = await db.query(`select public.reminder_feed($1) as f`, [JSON.parse(body).p_key]);
      await db.exec(`reset role`);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(r.rows[0].f));
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const env = { VITE_SUPABASE_URL: `http://127.0.0.1:${server.address().port}`, VITE_SUPABASE_ANON_KEY: 'test' };
  globalThis.Netlify = { env: { get: (k) => env[k] } };
  const call = (path) => remind(new Request(`https://site.example${path}`));

  const pharmacy = await (await call(`/api/remind?key=${key2}&category=pharmacy`)).text();
  assert.equal(pharmacy, '1 to-do at Any pharmacy:\n- Buy plasters');
  const ikea = await (await call(`/api/remind?key=${key2}&place=ikea`)).text();
  assert.match(ikea, /^1 to-do at IKEA Furuset:\n- Bookshelf\n\nUseful here:\n- Hallway bulbs: E27, 3000 K$/, 'first line only, plus the fact tagged for hardware shops');
  assert.doesNotMatch(ikea, /Water shutoff/, 'the emergency card never leaves the database');
  const digest = await (await call(`/api/remind?key=${key2}`)).text();
  assert.match(digest, /^Home Memory\n/);
  assert.match(digest, /To-dos: \d+ waiting/);
  const ics = await (await call(`/calendar.ics?key=${key2}`)).text();
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.ok((ics.match(/BEGIN:VEVENT/g) ?? []).length >= 3, 'the seeded house tasks are in the calendar');
  assert.match(ics, /SUMMARY:Clean gutters/);
  assert.equal((await call(`/api/remind?key=hmr_${'0'.repeat(64)}`)).status, 401, 'a well-formed but unknown key is rejected');
  await as(A, async () => { await db.query(`delete from feed_keys where label = 'e2e'`); });
  assert.equal((await call(`/api/remind?key=${key2}`)).status, 401, 'revoked key stops working through the whole chain');
  await new Promise((ok) => server.close(ok));
}

// 0008: due dates, addresses, realtime, feed fields; and upgrade.sql is safe to run again on a migrated database.
await as(A, async () => {
  const id = (await db.query(`insert into memories (household_id, body, status, due_on, due_time) values ($1, 'Buy milk', 'active', '2026-10-01', '18:00') returning id`, [hid])).rows[0].id;
  const r = (await db.query(`select due_on::text as d, due_time::text as t from memories where id = $1`, [id])).rows[0];
  assert.deepEqual(r, { d: '2026-10-01', t: '18:00:00' });
  await db.query(`insert into memories (household_id, body, due_on) values ($1, 'All day', '2026-10-02')`, [hid]);
  await rejects(() => db.query(`insert into memories (household_id, body, due_time) values ($1, 'time but no date', '09:00')`, [hid]), /memories_due_time_needs_date|check constraint/);
  await db.query(`update places set address = 'Storgata 5, 0155 Oslo' where name = 'Any pharmacy'`);
});
{
  await db.exec(buildSetup(UPGRADE_AFTER));
  await db.exec(buildSetup(UPGRADE_AFTER));
}
{
  let key3;
  await as(A, async () => { key3 = (await db.query(`select public.create_feed_key($1, 'due') as k`, [hid])).rows[0].k; });
  await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
  const f = (await db.query(`select public.reminder_feed($1) as f`, [key3])).rows[0].f;
  await db.exec(`reset role`);
  const milk = f.todos.find((x) => x.body === 'Buy milk');
  assert.deepEqual([milk.due_on, milk.due_time], ['2026-10-01', '18:00:00'], 'due date and time reach the feed');
  assert.equal(f.todos.find((x) => x.body === 'All day').due_time, null);
  assert.ok(f.places.some((p) => p.address === 'Storgata 5, 0155 Oslo'), 'place addresses reach the feed');
  await as(A, async () => { await db.query(`delete from feed_keys where label = 'due'`); });
}

// 0009: repeating to-dos, done_by, web push subscriptions, weekly done count.
{
  let ids = {};
  await as(A, async () => {
    const ins = async (body, extra) => (await db.query(`insert into memories (household_id, body, status, due_on, due_time, repeat_rule) values ($1, $2, 'active', $3, $4, $5) returning id`, [hid, body, ...extra])).rows[0].id;
    ids.weekly = await ins('Bins', ['2020-01-07', '07:30', 'weekly']);
    ids.monthly = await ins('Rent', ['2020-01-31', null, 'monthly']);
    ids.once = await ins('One-off', ['2020-01-07', null, null]);
    await rejects(() => db.query(`insert into memories (household_id, body, repeat_rule) values ($1, 'repeat without a date', 'daily')`, [hid]), /memories_repeat_rule_valid|check constraint/);
    await rejects(() => db.query(`insert into memories (household_id, body, due_on, repeat_rule) values ($1, 'bad rule', '2030-01-01', 'hourly')`, [hid]), /memories_repeat_rule_valid|check constraint/);
  });
  await as(C, async () => {
    assert.equal((await db.query(`select public.complete_memory($1) as n`, [ids.weekly])).rows[0].n, null, 'a stranger cannot complete');
  });
  await as(B, async () => {
    const next = (await db.query(`select public.complete_memory($1) as n`, [ids.weekly])).rows[0].n;
    assert.ok(next, 'a repeating to-do returns the next occurrence');
    const done = (await db.query(`select status, done_by from memories where id = $1`, [ids.weekly])).rows[0];
    assert.deepEqual(done, { status: 'done', done_by: B }, 'who ticked it off is recorded');
    const n = (await db.query(`select body, status, due_on::text as d, due_time::text as t, repeat_rule, author_id from memories where id = $1`, [next])).rows[0];
    assert.equal(n.status, 'active'); assert.equal(n.body, 'Bins'); assert.equal(n.t, '07:30:00'); assert.equal(n.repeat_rule, 'weekly');
    assert.equal(n.author_id, A, 'the next one keeps its author');
    const days = (await db.query(`select (due_on - current_date) as d, extract(dow from due_on) = extract(dow from date '2020-01-07') as sameweekday from memories where id = $1`, [next])).rows[0];
    assert.ok(days.d > 0 && days.d <= 7 && days.sameweekday, 'the next date is in the future and on the same weekday');
    assert.equal((await db.query(`select public.complete_memory($1) as n`, [ids.weekly])).rows[0].n, null, 'completing twice does nothing');
    const once = (await db.query(`select public.complete_memory($1) as n`, [ids.once])).rows[0].n;
    assert.equal(once, null, 'a one-off creates no next occurrence');
    const monthly = (await db.query(`select public.complete_memory($1) as n`, [ids.monthly])).rows[0].n;
    assert.ok(monthly);
    assert.ok((await db.query(`select due_on > current_date as ok from memories where id = $1`, [monthly])).rows[0].ok);
  });
  // web push subscriptions
  await as(A, async () => {
    await db.query(`select public.save_push_subscription('https://push.example/1', 'p256', 'authsecret', 'nb')`);
    assert.equal((await db.query(`select lang from web_push_subscriptions`)).rows[0].lang, 'nb');
  });
  await as(B, async () => {
    assert.equal((await db.query(`select * from web_push_subscriptions`)).rows.length, 0, 'you only see your own subscriptions');
    await db.query(`select public.save_push_subscription('https://push.example/1', 'p2', 'a2', 'en')`);
    assert.equal((await db.query(`select user_id from web_push_subscriptions`)).rows[0].user_id, B, 'a device that signs in as someone else takes the subscription');
    await rejects(() => db.query(`insert into web_push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/2', 'x', 'y')`, [A]), /row-level security/);
  });
  await as(A, async () => { assert.equal((await db.query(`select * from web_push_subscriptions`)).rows.length, 0); });
  await db.exec(`reset role`);
  await db.exec(buildSetup(UPGRADE_AFTER)); // safe to run again
  let k;
  await as(A, async () => { k = (await db.query(`select public.create_feed_key($1, 'week') as k`, [hid])).rows[0].k; });
  await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
  const f = (await db.query(`select public.reminder_feed($1) as f`, [k])).rows[0].f;
  await db.exec(`reset role`);
  assert.ok(f.done_week >= 3, 'finished to-dos this week are counted');
  assert.ok(f.todos.some((x) => x.repeat_rule === 'weekly'), 'repeat rules reach the feed');
  await as(A, async () => { await db.query(`delete from feed_keys where label = 'week'`); });
}

// 0010: daily AI limits and account deletion.
{
  await as(A, async () => {
    const take = async (fn, limit) => (await db.query(`select public.ai_take($1, $2) as ok`, [fn, limit])).rows[0].ok;
    assert.deepEqual([await take('read-label', 2), await take('read-label', 2), await take('read-label', 2)], [true, true, false], 'the third use of the day is refused');
    assert.equal(await take('suggest', 2), true, 'each function has its own count');
  });
  await as(B, async () => {
    assert.equal((await db.query(`select public.ai_take('read-label', 2) as ok`)).rows[0].ok, true, 'each person has their own count');
    await rejects(() => db.query(`select * from ai_usage`), /permission denied/);
  });
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`);
  assert.equal((await db.query(`select public.ai_take('x', 5) as ok`)).rows[0].ok, false, 'not signed in: refused');

  // Account deletion: a lone user's household disappears; in a shared household the data stays with the partner.
  const D = '66666666-6666-6666-6666-666666666666';
  await db.exec(`insert into auth.users values ('${D}')`);
  let solo;
  await as(D, async () => {
    solo = (await db.query(`select public.create_household('Solo', 'Dee') as id`)).rows[0].id;
    await db.query(`insert into memories (household_id, body) values ($1, 'mine')`, [solo]);
  });
  await as(D, async () => { await db.query(`select public.delete_my_account()`); });
  await db.exec(`reset role`);
  assert.equal((await db.query(`select count(*)::int as n from households where id = $1`, [solo])).rows[0].n, 0, 'a lone user takes the household with them');
  assert.equal((await db.query(`select count(*)::int as n from auth.users where id = $1`, [D])).rows[0].n, 0, 'the user is gone');

  const E = '77777777-7777-7777-7777-777777777777';
  await db.exec(`insert into auth.users values ('${E}')`);
  const liveCode = (await db.query(`select invite_code from households where id = $1`, [hid])).rows[0].invite_code;
  await as(E, async () => { await db.query(`select public.join_household($1, 'Eve')`, [liveCode]); await db.query(`insert into memories (household_id, body) values ($1, 'from eve')`, [hid]); });
  await as(E, async () => { await db.query(`select public.delete_my_account()`); });
  await db.exec(`reset role`);
  const kept = (await db.query(`select author_id from memories where body = 'from eve'`)).rows[0];
  assert.ok(kept && kept.author_id !== E, 'a shared household keeps the to-do, handed to a remaining member');
  assert.equal((await db.query(`select count(*)::int as n from household_members where user_id = $1`, [E])).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from households where id = $1`, [hid])).rows[0].n, 1, 'the shared household survives');
}

// 0011: giving a to-do to someone, and pinning.
{
  await as(A, async () => {
    await db.query(`insert into memories (household_id, body, assignee_id, pinned) values ($1, 'for the wife', $2, true)`, [hid, B]);
    await rejects(() => db.query(`insert into memories (household_id, body, assignee_id) values ($1, 'for a stranger', $2)`, [hid, C]), /assignee is not in this household/);
    const id = (await db.query(`insert into memories (household_id, body, assignee_id, due_on, repeat_rule) values ($1, 'weekly bins', $2, current_date, 'weekly') returning id`, [hid, B])).rows[0].id;
    const next = (await db.query(`select public.complete_memory($1) as n`, [id])).rows[0].n;
    assert.equal((await db.query(`select assignee_id from memories where id = $1`, [next])).rows[0].assignee_id, B, 'a repeating to-do keeps who it is for');
  });
  await as(B, async () => {
    const r = (await db.query(`select assignee_id, pinned from memories where body = 'for the wife'`)).rows[0];
    assert.deepEqual([r.assignee_id, r.pinned], [B, true], 'the partner sees it');
  });
}

// 0012: the table that remembers announced reminders is for the server only.
await as(A, async () => { await rejects(() => db.query(`select * from due_pushes`), /permission denied/); });
for (const t of ['post_alert_accounts', 'post_alert_seen', 'post_alert_devices', 'post_signins', 'post_config']) await as(A, async () => { await rejects(() => db.query(`select * from ${t}`), /permission denied/); });

// 0018: Post's setup lives in the database. A signed-in app user cannot call the helpers; the owner (the SQL editor) can.
{
  await as(A, async () => {
    await rejects(() => db.query(`select public.post_setup('11111111-2222-3333-4444-555555555555', 'a@outlook.com')`), /permission denied/);
    await rejects(() => db.query(`select public.post_allow('a@outlook.com')`), /permission denied/);
    await rejects(() => db.query(`select public.post_cron_renew()`), /permission denied/);
  });
  await rejects(() => db.query(`select public.post_setup('not-a-client-id')`), /does not look like an Application \(client\) ID/);
  await rejects(() => db.query(`select public.post_allow('nobody')`), /does not look like an email/);
  const said = (await db.query(`select public.post_setup('  11111111-2222-3333-4444-55555555ABCD  ', ' Andreas@Outlook.com ') as m`)).rows[0].m;
  assert.match(said, /client ID 11111111-2222-3333-4444-55555555abcd/);
  await db.query(`select public.post_allow('andreas@firma.no')`);
  await db.query(`select public.post_allow('ANDREAS@outlook.com')`); // again: not added twice
  const cfg = Object.fromEntries((await db.query(`select key, value from public.post_config`)).rows.map((r) => [r.key, r.value]));
  assert.equal(cfg.ms_client_id, '11111111-2222-3333-4444-55555555abcd');
  assert.equal(cfg.allowed_emails, 'andreas@outlook.com,andreas@firma.no');
  await db.query(`select public.post_setup('99999999-2222-3333-4444-555555555555')`); // changing the id keeps the allowed mailboxes
  assert.equal((await db.query(`select value from public.post_config where key = 'allowed_emails'`)).rows[0].value, 'andreas@outlook.com,andreas@firma.no');
  assert.equal((await db.query(`select public.post_cron_renew()`)).rows.length, 1, 'nothing to do before the function has written its address');
  // upgrading again must not fail even where pg_cron and pg_net do not exist (here): the schedule is optional
  await db.exec(readFileSync(new URL('../migrations/0018_post_setup.sql', import.meta.url), 'utf8'));
}

// 0013: notes, checklist, priority, reminder lead time, and the new repeat rules.
{
  await as(A, async () => {
    const mk = async (rule, due) => (await db.query(`insert into memories (household_id, body, due_on, repeat_rule, notes, checklist, priority, remind_before) values ($1, $2, $3, $4, 'remember the keys', '[{"id":"a","text":"one","done":true},{"id":"b","text":"two","done":false}]', 2, 30) returning id`, [hid, `rep ${rule}`, due, rule])).rows[0].id;
    const dueOf = async (id) => (await db.query(`select due_on::text as d from memories where id = $1`, [id])).rows[0].d;
    // Friday -> Monday for weekdays; two weeks for biweekly. (Dates are in the past, so the loop steps until it passes today.)
    const fri = await mk('weekdays', '2026-01-02');
    const next = (await db.query(`select public.complete_memory($1) as n`, [fri])).rows[0].n;
    const nd = await dueOf(next);
    assert.ok(!['Saturday', 'Sunday'].includes(new Date(`${nd}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })), 'weekdays never lands on a weekend');
    const bi = await mk('biweekly', '2026-01-02');
    const nb = (await db.query(`select public.complete_memory($1) as n`, [bi])).rows[0].n;
    assert.equal(((new Date(`${await dueOf(nb)}T00:00:00Z`) - new Date('2026-01-02T00:00:00Z')) / 86400000) % 14, 0, 'every other week steps in 14 days');
    const row = (await db.query(`select notes, priority, remind_before, checklist from memories where id = $1`, [nb])).rows[0];
    assert.deepEqual([row.notes, row.priority, row.remind_before], ['remember the keys', 2, 30], 'details carry over');
    assert.deepEqual(row.checklist.map((c) => c.done), [false, false], 'the checklist starts unticked again');
    await rejects(() => db.query(`insert into memories (household_id, body, priority) values ($1, 'x', 9)`, [hid]), /memories_priority_valid|check constraint/);
    await rejects(() => db.query(`insert into memories (household_id, body, checklist) values ($1, 'x', '{"a":1}')`, [hid]), /memories_checklist_valid|check constraint/);
    await rejects(() => db.query(`insert into memories (household_id, body, due_on, repeat_rule) values ($1, 'x', '2026-10-10', 'hourly')`, [hid]), /memories_repeat_rule_valid|check constraint/);
  });
}

// 0014: tags and manual order.
{
  await as(A, async () => {
    const id = (await db.query(`insert into memories (household_id, body, due_on, repeat_rule, tags, sort_order) values ($1, 'tagged', '2026-01-02', 'weekly', '{garden,weekend}', 1500.5) returning id`, [hid])).rows[0].id;
    const next = (await db.query(`select public.complete_memory($1) as n`, [id])).rows[0].n;
    const r = (await db.query(`select tags, sort_order from memories where id = $1`, [next])).rows[0];
    assert.deepEqual(r.tags, ['garden', 'weekend'], 'tags carry over to the next occurrence');
    assert.equal(r.sort_order, null, 'the new one starts without a manual place');
    assert.equal((await db.query(`select id from memories where tags @> '{garden}'`)).rows.length >= 1, true, 'tags can be searched');
    await rejects(() => db.query(`insert into memories (household_id, body, tags) values ($1, 'x', $2)`, [hid, Array.from({ length: 13 }, (_, i) => `t${i}`)]), /memories_tags_valid|check constraint/);
  });
}

// 0015: duration and leave-by reminders.
{
  await as(A, async () => {
    const id = (await db.query(`insert into memories (household_id, body, due_on, due_time, repeat_rule, duration_min, remind_travel) values ($1, 'dentist', '2026-01-02', '10:00', 'monthly', 45, true) returning id`, [hid])).rows[0].id;
    const next = (await db.query(`select public.complete_memory($1) as n`, [id])).rows[0].n;
    const r = (await db.query(`select duration_min, remind_travel from memories where id = $1`, [next])).rows[0];
    assert.equal(r.duration_min, 45, 'duration carries over');
    assert.equal(r.remind_travel, true, 'leave-by carries over');
    assert.equal((await db.query(`select remind_travel from memories where body = 'buy paracetamol'`)).rows[0].remind_travel, false, 'off by default');
    await rejects(() => db.query(`insert into memories (household_id, body, duration_min) values ($1, 'x', 0)`, [hid]), /memories_duration_valid|check constraint/);
    await rejects(() => db.query(`insert into memories (household_id, body, duration_min) values ($1, 'x', 2000)`, [hid]), /memories_duration_valid|check constraint/);
  });
}

// 0026: quiet places and "no ping" to-dos.
{
  await as(A, async () => {
    const ikeaId = (await db.query(`insert into places (household_id, name, kind, lat, lon, radius_m) values ($1, 'Old flat', 'fixed', 59.93, 10.9, 150) returning id`, [hid])).rows[0].id;
    assert.equal((await db.query(`select silent from places where id = $1`, [ikeaId])).rows[0].silent, false, 'places ring by default');
    await db.query(`update places set silent = true where id = $1`, [ikeaId]);
    assert.equal((await db.query(`select silent from places where id = $1`, [ikeaId])).rows[0].silent, true);
    await db.query(`update places set name = 'Home', address = 'New street 1' where id = $1`, [ikeaId]);
    const r = (await db.query(`select name, address, lat, lon from places where id = $1`, [ikeaId])).rows[0];
    assert.deepEqual([r.name, r.address, r.lat, r.lon], ['Home', 'New street 1', 59.93, 10.9], 'a place can be renamed and keeps its spot');
    const id = (await db.query(`insert into memories (household_id, body, place_id, place_trigger) values ($1, 'fix the gutter', $2, 'none') returning id`, [hid, ikeaId])).rows[0].id;
    assert.equal((await db.query(`select place_trigger from memories where id = $1`, [id])).rows[0].place_trigger, 'none');
    await db.query(`delete from places where id = $1`, [ikeaId]);
    const after = (await db.query(`select place_id, place_trigger from memories where id = $1`, [id])).rows[0];
    assert.deepEqual([after.place_id, after.place_trigger], [null, 'none'], 'deleting a place leaves its to-dos without a place');
  });
}

// 0016: "when I leave".
{
  await as(A, async () => {
    const id = (await db.query(`insert into memories (household_id, body, due_on, repeat_rule, place_trigger) values ($1, 'diapers', '2026-01-02', 'weekly', 'leave') returning id`, [hid])).rows[0].id;
    const next = (await db.query(`select public.complete_memory($1) as n`, [id])).rows[0].n;
    assert.equal((await db.query(`select place_trigger from memories where id = $1`, [next])).rows[0].place_trigger, 'leave', 'the trigger carries over');
    assert.equal((await db.query(`select place_trigger from memories where body = 'buy paracetamol'`)).rows[0].place_trigger, 'arrive', 'arrive by default');
    await rejects(() => db.query(`insert into memories (household_id, body, place_trigger) values ($1, 'x', 'sideways')`, [hid]), /memories_place_trigger_valid|check constraint/);
  });
}

// 0020: condition report items.
{
  await as(A, async () => {
    await db.query(`insert into condition_items (household_id, source_key, part, tg, area) values ($1, 'r/wall', 'Retaining wall', 'TG3', 'plot')`, [hid]);
    await rejects(() => db.query(`insert into condition_items (household_id, source_key, part, tg) values ($1, 'r/dup', 'x', 'TG9')`, [hid]), /condition_items_tg_check|check constraint/);
    await rejects(() => db.query(`insert into condition_items (household_id, source_key, part, tg) values ($1, 'r/wall', 'again', 'TG2')`, [hid]), /duplicate key|unique/);
    await db.query(`update condition_items set status = 'done', done_at = now() where source_key = 'r/wall'`);
    assert.equal((await db.query(`select status from condition_items where source_key = 'r/wall'`)).rows[0].status, 'done');
  });
  await as(C, async () => {
    assert.equal((await db.query(`select * from condition_items`)).rows.length, 0, 'a stranger sees no report items');
    await rejects(() => db.query(`insert into condition_items (household_id, source_key, part, tg) values ($1, 'r/x', 'x', 'TG2')`, [hid]), /row-level security/);
  });
}

// 0021: weather rules and what was ticked off.
{
  let rid;
  await as(A, async () => {
    rid = (await db.query(`insert into weather_rules (household_id, name, scenario, items) values ($1, 'Rain', 'rain', '["Pillows","Sandpit"]') returning id`, [hid])).rows[0].id;
    await rejects(() => db.query(`insert into weather_rules (household_id, name, scenario) values ($1, 'x', 'hail')`, [hid]), /weather_rules_scenario_check|check constraint/);
    await rejects(() => db.query(`insert into weather_rules (household_id, name, scenario, at_time) values ($1, 'x', 'rain', '7:30')`, [hid]), /weather_rules_at_time_check|check constraint/);
    await db.query(`insert into weather_done (rule_id, household_id, for_date, items) values ($1, $2, '2026-10-27', '["Pillows"]')`, [rid, hid]);
    await rejects(() => db.query(`insert into weather_done (rule_id, household_id, for_date) values ($1, $2, '2026-10-27')`, [rid, hid]), /duplicate key|unique/);
  });
  await as(C, async () => {
    assert.equal((await db.query(`select * from weather_rules`)).rows.length, 0, 'a stranger sees no weather rules');
    assert.equal((await db.query(`select * from weather_done`)).rows.length, 0);
    await rejects(() => db.query(`insert into weather_rules (household_id, name, scenario) values ($1, 'x', 'rain')`, [hid]), /row-level security/);
  });
  await as(A, async () => {
    await db.query(`delete from weather_rules where id = $1`, [rid]);
    assert.equal((await db.query(`select * from weather_done`)).rows.length, 0, 'deleting a rule removes its ticks');
  });
}

// 0022: appliances, contacts, cost log; weather lead and owner.
{
  let cid, aid;
  await as(A, async () => {
    cid = (await db.query(`insert into contacts (household_id, name, trade, phone) values ($1, 'Per Rør', 'plumber', '+47 123 45 678') returning id`, [hid])).rows[0].id;
    aid = (await db.query(`insert into appliances (household_id, name, warranty_until, price_nok, contact_id) values ($1, 'Dishwasher', '2027-03-01', 6990, $2) returning id`, [hid, cid])).rows[0].id;
    await db.query(`insert into house_costs (household_id, title, amount_nok, contact_id, appliance_id) values ($1, 'New pump', 1250.50, $2, $3)`, [hid, cid, aid]);
    await rejects(() => db.query(`insert into house_costs (household_id, title, amount_nok) values ($1, 'x', -5)`, [hid]), /house_costs_amount_nok_check|check constraint/);
    await rejects(() => db.query(`insert into appliances (household_id, name, price_nok) values ($1, 'x', -1)`, [hid]), /appliances_price_nok_check|check constraint/);
    await db.query(`insert into weather_rules (household_id, name, scenario, lead, lead_hours) values ($1, 'Rain soon', 'rain', 'hours_before', 3)`, [hid]);
    await rejects(() => db.query(`insert into weather_rules (household_id, name, scenario, lead, lead_hours) values ($1, 'x', 'rain', 'hours_before', 30)`, [hid]), /lead_hours_check|check constraint/);
    await rejects(() => db.query(`insert into weather_rules (household_id, name, scenario, lead) values ($1, 'x', 'rain', 'whenever')`, [hid]), /weather_rules_lead_check|check constraint/);
    await db.query(`update maintenance_tasks set contact_id = $1 where id = (select id from maintenance_tasks where household_id = $2 limit 1)`, [cid, hid]);
  });
  await as(C, async () => {
    for (const t of ['contacts', 'appliances', 'house_costs']) assert.equal((await db.query(`select * from ${t}`)).rows.length, 0, `a stranger sees no ${t}`);
    await rejects(() => db.query(`insert into contacts (household_id, name) values ($1, 'x')`, [hid]), /row-level security/);
    await rejects(() => db.query(`insert into appliances (household_id, name) values ($1, 'x')`, [hid]), /row-level security/);
  });
  await as(A, async () => {
    await db.query(`delete from contacts where id = $1`, [cid]);
    assert.equal((await db.query(`select contact_id from appliances where id = $1`, [aid])).rows[0].contact_id, null, 'deleting a contact only unlinks it');
    assert.equal((await db.query(`select contact_id from house_costs`)).rows[0].contact_id, null);
  });
}

// 0023: weather places (Home and others), a rule's place.
{
  let pid;
  await as(A, async () => {
    pid = (await db.query(`insert into weather_places (household_id, name, address, lat, lon, is_home) values ($1, 'Hjemme', 'Storgata 5, Oslo', 59.93, 10.75, true) returning id`, [hid])).rows[0].id;
    await rejects(() => db.query(`insert into weather_places (household_id, name, lat, lon, is_home) values ($1, 'Another home', 60, 10, true)`, [hid]), /weather_places_one_home|duplicate key|unique/);
    await db.query(`insert into weather_places (household_id, name, lat, lon) values ($1, 'Hytta', 61.1, 9.2)`, [hid]);
    await rejects(() => db.query(`insert into weather_places (household_id, name, lat, lon) values ($1, 'Nowhere', 95, 10)`, [hid]), /weather_places_lat_check|check constraint/);
    await db.query(`insert into weather_rules (household_id, name, scenario, place_id) values ($1, 'Cabin frost', 'frost', $2)`, [hid, pid]);
  });
  await as(C, async () => {
    assert.equal((await db.query(`select * from weather_places`)).rows.length, 0, 'a stranger sees no weather places');
    await rejects(() => db.query(`insert into weather_places (household_id, name, lat, lon) values ($1, 'x', 1, 1)`, [hid]), /row-level security/);
  });
  await as(A, async () => {
    await db.query(`delete from weather_places where id = $1`, [pid]);
    assert.equal((await db.query(`select place_id from weather_rules where name = 'Cabin frost'`)).rows[0].place_id, null, 'deleting a place only unlinks the rule');
  });
}

// 0024: weather to-dos are made once per alert.
{
  let rid;
  await as(A, async () => {
    rid = (await db.query(`insert into weather_rules (household_id, name, scenario) values ($1, 'Rain todos', 'rain') returning id`, [hid])).rows[0].id;
    assert.equal((await db.query(`select make_todos from weather_rules where id = $1`, [rid])).rows[0].make_todos, true, 'on by default');
    await db.query(`insert into weather_made (rule_id, household_id, for_date, memory_ids) values ($1, $2, '2026-11-10', array[gen_random_uuid()])`, [rid, hid]);
    await rejects(() => db.query(`insert into weather_made (rule_id, household_id, for_date) values ($1, $2, '2026-11-10')`, [rid, hid]), /duplicate key|unique/);
  });
  await as(C, async () => {
    assert.equal((await db.query(`select * from weather_made`)).rows.length, 0, 'a stranger sees nothing');
    await rejects(() => db.query(`insert into weather_made (rule_id, household_id, for_date) values ($1, $2, '2026-11-11')`, [rid, hid]), /row-level security/);
  });
  await as(A, async () => {
    await db.query(`delete from weather_rules where id = $1`, [rid]);
    assert.equal((await db.query(`select * from weather_made where rule_id = $1`, [rid])).rows.length, 0, 'deleting a rule removes its record');
  });
}

// 0025: beredskap settings and stock.
{
  await as(A, async () => {
    await db.query(`insert into prep_settings (household_id, adults, children, pets) values ($1, 2, 1, 1)`, [hid]);
    await rejects(() => db.query(`insert into prep_settings (household_id, adults) values ($1, 0)`, [hid]), /duplicate key|prep_settings_adults_check|check constraint/);
    await db.query(`update prep_settings set days = 10, lead_days = 45 where household_id = $1`, [hid]);
    await rejects(() => db.query(`update prep_settings set days = 99 where household_id = $1`, [hid]), /prep_settings_days_check|check constraint/);
    await db.query(`insert into prep_stock (household_id, key, name, category, qty, unit, expires_on) values ($1, 'water', 'Water', 'water', 12, 'litres', '2027-03-01')`, [hid]);
    await rejects(() => db.query(`insert into prep_stock (household_id, name, qty) values ($1, 'x', -1)`, [hid]), /prep_stock_qty_check|check constraint/);
    await rejects(() => db.query(`insert into prep_stock (household_id, name, renew_months) values ($1, 'x', 0)`, [hid]), /prep_stock_renew_months_check|check constraint/);
  });
  await as(C, async () => {
    assert.equal((await db.query(`select * from prep_stock`)).rows.length, 0, 'a stranger sees no stock');
    assert.equal((await db.query(`select * from prep_settings`)).rows.length, 0);
    await rejects(() => db.query(`insert into prep_stock (household_id, name) values ($1, 'x')`, [hid]), /row-level security/);
    await rejects(() => db.query(`insert into prep_settings (household_id) values ($1)`, [hid]), /row-level security|duplicate key/);
  });
}

assert.equal(readFileSync(new URL('../setup.sql', import.meta.url), 'utf8'), buildSetup(), 'setup.sql is stale: run npm run build:setup');
assert.equal(readFileSync(new URL('../upgrade.sql', import.meta.url), 'utf8'), buildSetup(UPGRADE_AFTER), 'upgrade.sql is stale: run npm run build:setup');
assert.equal(readFileSync(new URL('../post.sql', import.meta.url), 'utf8'), buildPost(), 'post.sql is stale: run npm run build:setup');

console.log('RLS checks passed');
