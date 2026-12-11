import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { PGlite } from "@electric-sql/pglite";

/*
 * Supabase's own migrations (supabase/migrations), run in PGlite: Postgres in WebAssembly, in this process. Supabase
 * is the database in production; this only checks that the SQL loads and that the money functions do what the store
 * in memory (fakes.ts) does, without a Supabase project.
 */

const MIGRATIONS = join(import.meta.dirname, "../../../../supabase/migrations");

/** What Supabase has before rendr's migrations run: the auth schema's users and the API's roles. */
const SUPABASE = `
  create schema auth;
  create table auth.users (id uuid primary key);
  create role anon;
  create role authenticated;
  create role service_role;
`;

const MIA = "00000000-0000-0000-0000-00000000000a";
const TOP_UP = "00000000-0000-0000-0000-0000000000f1";

async function database(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE);
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  await db.query("insert into auth.users (id) values ($1)", [MIA]);
  await db.query("insert into public.accounts (user_id, email) values ($1, 'mia@example.com')", [MIA]);
  return db;
}

async function call(db: PGlite, sql: string, params: unknown[]): Promise<string> {
  const result = await db.query<{ outcome: string }>(`select ${sql} as outcome`, params);
  return result.rows[0]!.outcome;
}

async function balance(db: PGlite): Promise<number> {
  const result = await db.query<{ balance_micros: string | number }>("select balance_micros from public.accounts where user_id = $1", [MIA]);
  return Number(result.rows[0]!.balance_micros);
}

async function addTopUp(db: PGlite, micros = 10_000_000): Promise<void> {
  await db.query("insert into public.top_ups (id, user_id, amount_micros, checkout_session_id) values ($1, $2, $3, 'cks_1')", [TOP_UP, MIA, micros]);
}

test("the migrations load into Postgres", async () => {
  const db = await database();
  const tables = await db.query<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'public' order by 1");
  assert.deepEqual(
    tables.rows.map((row) => row.table_name),
    ["accounts", "api_keys", "balance_entries", "device_logins", "machines", "top_ups", "uploads"],
  );
});

test("credit_top_up adds a top-up once", async () => {
  const db = await database();
  await addTopUp(db);
  const credit = "public.credit_top_up($1, 'pay_1', 1180, now())";
  assert.equal(await call(db, credit, [TOP_UP]), "credited");
  assert.equal(await call(db, credit, [TOP_UP]), "already");
  assert.equal(await balance(db), 10_000_000);
  const entries = await db.query<{ ref: string; kind: string }>("select ref, kind from public.balance_entries");
  assert.deepEqual(entries.rows, [{ ref: "payment:pay_1", kind: "top-up" }]);
  assert.equal(await call(db, "public.credit_top_up($1, 'pay_2', 1000, now())", ["00000000-0000-0000-0000-0000000000ff"]), "missing");
});

test("take_back never takes more than the top-up added, and restore_take_back gives a dispute's back once", async () => {
  const db = await database();
  await addTopUp(db);
  await call(db, "public.credit_top_up($1, 'pay_1', 1000, now())", [TOP_UP]);
  assert.equal(await call(db, "public.take_back($1, 4000000, 'refund', 'refund:r1', now())", [TOP_UP]), "added");
  assert.equal(await call(db, "public.take_back($1, 4000000, 'refund', 'refund:r1', now())", [TOP_UP]), "duplicate");
  assert.equal(await balance(db), 6_000_000);
  assert.equal(await call(db, "public.take_back($1, 10000000, 'dispute', 'dispute:d1', now())", [TOP_UP]), "added");
  assert.equal(await balance(db), 0, "capped at the 6.00 left of it");
  assert.equal(await call(db, "public.restore_take_back($1, 'dispute:d1', 'dispute-restore:d1', now())", [TOP_UP]), "added");
  assert.equal(await call(db, "public.restore_take_back($1, 'dispute:d1', 'dispute-restore:d1', now())", [TOP_UP]), "duplicate");
  assert.equal(await call(db, "public.restore_take_back($1, 'dispute:d2', 'dispute-restore:d2', now())", [TOP_UP]), "missing");
  assert.equal(await call(db, "public.take_back($1, 10000000, 'dispute', 'dispute:d2', now())", [TOP_UP]), "duplicate", "a dispute won before it opened takes nothing when the opening arrives");
  assert.equal(await balance(db), 6_000_000);
  await assert.rejects(db.query("select public.take_back($1, 1, 'usage', 'x', now())", [TOP_UP]), /refunds and disputes/);
});

test("take_back takes nothing from a top-up that added nothing", async () => {
  const db = await database();
  await call(db, "public.add_balance_entry($1, 50000000, 'adjustment', 'a1', now())", [MIA]);
  await addTopUp(db, 25_000_000);
  assert.equal(await call(db, "public.take_back($1, 25000000, 'refund', 'refund:r1', now())", [TOP_UP]), "unpaid", "still pending");
  await db.query("update public.top_ups set status = 'mismatch', payment_id = 'pay_1' where id = $1", [TOP_UP]);
  assert.equal(await call(db, "public.take_back($1, 25000000, 'refund', 'refund:r1', now())", [TOP_UP]), "unpaid", "a payment that didn't match");
  assert.equal(await call(db, "public.take_back($1, 25000000, 'dispute', 'dispute:d1', now())", [TOP_UP]), "unpaid");
  assert.equal(await balance(db), 50_000_000);
});

test("add_balance_entry adds an adjustment once, and the balance can go below zero", async () => {
  const db = await database();
  assert.equal(await call(db, "public.add_balance_entry($1, -2500000, 'adjustment', 'adjustment:a1', now())", [MIA]), "added");
  assert.equal(await call(db, "public.add_balance_entry($1, -2500000, 'adjustment', 'adjustment:a1', now())", [MIA]), "duplicate");
  assert.equal(await balance(db), -2_500_000);
  await assert.rejects(db.query("select public.add_balance_entry($1, 1, 'top-up', 'x', now())", [MIA]), /adjustments/);
});

const LAUNCH_1 = "00000000-0000-0000-0000-0000000000a1";
const LAUNCH_2 = "00000000-0000-0000-0000-0000000000a2";

/** reserve_machine for a g6.xlarge (4 vCPUs, $1.39/hour) with the given balance minimum and vCPU cap. */
function reserve(db: PGlite, launchId: string, minBalance = 10_000_000, maxVcpus = 8): Promise<string> {
  return call(db, "public.reserve_machine($1, $2, 'job', 'p-1', 'g6.xlarge', 4, 1390000, now(), $3, $4)", [launchId, MIA, minBalance, maxVcpus]);
}

test("reserve_machine checks the balance and the vCPU cap, and finds a retried launch", async () => {
  const db = await database();
  assert.equal(await reserve(db, LAUNCH_1), "balance", "an empty account starts nothing");
  await call(db, "public.add_balance_entry($1, 10000000, 'adjustment', 'a1', now())", [MIA]);
  assert.equal(await reserve(db, LAUNCH_1), "reserved");
  assert.equal(await reserve(db, LAUNCH_1), "already");
  assert.equal(await reserve(db, LAUNCH_2, 10_000_000, 4), "cap", "4 vCPUs on, and 4 more is over 4");
  assert.equal(await reserve(db, LAUNCH_2, 10_000_000, 8), "reserved");
  await db.query("update public.machines set ended_at = now(), ended_reason = 'gone' where launch_id = $1", [LAUNCH_1]);
  assert.equal(await reserve(db, "00000000-0000-0000-0000-0000000000a3", 10_000_000, 8), "reserved", "an ended machine frees its vCPUs");
});

test("charge_machine charges each stretch of time once, never past now", async () => {
  const db = await database();
  await call(db, "public.add_balance_entry($1, 10000000, 'adjustment', 'a1', now())", [MIA]);
  await reserve(db, LAUNCH_1);
  const started = new Date(Date.now() - 3_600_000);
  await db.query("select public.machine_launched($1, 'i-1', $2)", [LAUNCH_1, started.toISOString()]);
  const charge = (until: Date) => db.query<{ balance: string }>("select public.charge_machine($1, $2) as balance", [LAUNCH_1, until.toISOString()]);
  const halfHour = new Date(started.getTime() + 1_800_000);
  assert.equal(Number((await charge(halfHour)).rows[0]!.balance), 10_000_000 - 695_000);
  assert.equal(Number((await charge(halfHour)).rows[0]!.balance), 10_000_000 - 695_000, "the same time again charges nothing");
  assert.equal(Number((await charge(started)).rows[0]!.balance), 10_000_000 - 695_000, "nor does earlier time");
  // An hour from now is charged only up to now: an hour in all.
  const balance = Number((await charge(new Date(Date.now() + 3_600_000))).rows[0]!.balance);
  assert.ok(Math.abs(balance - (10_000_000 - 1_390_000)) < 2_000, String(balance));
  const usage = await db.query<{ n: number }>("select count(*)::int as n from public.balance_entries where kind = 'usage'");
  assert.equal(usage.rows[0]!.n, 2);
  assert.equal((await db.query<{ balance: string | null }>("select public.charge_machine($1, now()) as balance", ["00000000-0000-0000-0000-0000000000ff"])).rows[0]!.balance, null);
});

test("adopt_machine records a machine rendr has no row for, once, and tells an open row from an ended one", async () => {
  const db = await database();
  const adopt = (launchId: string, instanceId: string, userId = MIA) =>
    call(db, "public.adopt_machine($1, $2, $3, 'gpu', null, 'g6.xlarge', 4, 1390000, now(), now())", [launchId, instanceId, userId]);
  assert.equal(await adopt(LAUNCH_1, "i-1"), "added");
  assert.equal(await adopt(LAUNCH_1, "i-2"), "open", "another task adopted it a moment ago: it keeps running");
  assert.equal(await adopt(LAUNCH_2, "i-1"), "open");
  await db.query("update public.machines set ended_at = now(), ended_reason = 'balance' where launch_id = $1", [LAUNCH_1]);
  assert.equal(await adopt(LAUNCH_1, "i-1"), "ended");
  const gone = "00000000-0000-0000-0000-00000000000b";
  assert.equal(await adopt(LAUNCH_2, "i-9", gone), "no-account", "a customer deleted while their machine ran");
  await db.query("insert into auth.users (id) values ($1)", [gone]);
  assert.equal(await adopt(LAUNCH_2, "i-9", gone), "no-account", "signed up, but no account to charge");
});

test("reserve_storage counts bytes only while they fit under the quota", async () => {
  const db = await database();
  const reserveStorage = (bytes: number) => db.query<{ ok: boolean }>("select public.reserve_storage($1, $2, 1000) as ok", [MIA, bytes]);
  assert.equal((await reserveStorage(600)).rows[0]!.ok, true);
  assert.equal((await reserveStorage(600)).rows[0]!.ok, false);
  assert.equal((await reserveStorage(400)).rows[0]!.ok, true);
  const stored = await db.query<{ stored_bytes: string }>("select stored_bytes from public.accounts where user_id = $1", [MIA]);
  assert.equal(Number(stored.rows[0]!.stored_bytes), 1000);
  assert.equal((await db.query<{ ok: boolean }>("select public.reserve_storage($1, 1, 1000) as ok", ["00000000-0000-0000-0000-0000000000ff"])).rows[0]!.ok, false);
});

test("count_download keeps to a daily limit, and add_stored_bytes never goes below zero", async () => {
  const db = await database();
  const count = (bytes: number, day: string) => db.query<{ ok: boolean }>("select public.count_download($1, $2, 100, $3) as ok", [MIA, bytes, day]);
  assert.equal((await count(60, "2026-12-08")).rows[0]!.ok, true);
  assert.equal((await count(60, "2026-12-08")).rows[0]!.ok, false);
  assert.equal((await count(40, "2026-12-08")).rows[0]!.ok, true);
  assert.equal((await count(60, "2026-12-09")).rows[0]!.ok, true, "a new day starts again");
  await db.query("select public.add_stored_bytes($1, 500)", [MIA]);
  await db.query("select public.add_stored_bytes($1, -800)", [MIA]);
  const stored = await db.query<{ stored_bytes: string }>("select stored_bytes from public.accounts where user_id = $1", [MIA]);
  assert.equal(Number(stored.rows[0]!.stored_bytes), 0);
});
