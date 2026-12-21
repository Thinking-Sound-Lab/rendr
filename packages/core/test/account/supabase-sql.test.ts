import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { McpOAuth, mcpMetadata, mcpResource } from "../../src/account/mcp-oauth.ts";
import { HEARD_FROM } from "../../src/account/onboarding.ts";
import { newSecret, sha256 } from "../../src/account/api-keys.ts";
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
    ["accounts", "api_keys", "balance_entries", "credit_entries", "device_logins", "machines", "mcp_grants", "mcp_used_refresh", "pending_audio", "skills_checkouts", "skills_events", "skills_purchases", "subscription_checkouts", "subscription_payments", "subscription_periods", "subscriptions", "top_ups", "uploads"],
  );
});

test("accounts.heard_from takes exactly the choices the website offers, and starts empty", async () => {
  const db = await database();
  const heardFrom = async () =>
    (await db.query<{ heard_from: string | null }>("select heard_from from public.accounts where user_id = $1", [MIA])).rows[0]!.heard_from;
  assert.equal(await heardFrom(), null);
  for (const source of Object.keys(HEARD_FROM)) {
    await db.query("update public.accounts set heard_from = $2 where user_id = $1", [MIA, source]);
    assert.equal(await heardFrom(), source);
  }
  await assert.rejects(db.query("update public.accounts set heard_from = 'friend' where user_id = $1", [MIA]), /heard_from/);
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

test("a paid subscription meters GPU seconds and audio together and resets on a verified renewal", async () => {
  const db = await database();
  const now = Date.now();
  const paid = {
    plan: "creator", session: "session1", subscriptionId: "sub1", customerId: "cust1", paymentId: "pay1",
    starts: new Date(now-86400000).toISOString(), ends: new Date(now+29*86400000).toISOString(),
    totalCents: 1900, netCents: 1900, cancelling: false,
  };
  const pay = (change = {}) => call(db, "public.apply_subscription_payment($1)", [JSON.stringify({ ...paid, ...change })]);
  const left = async () => Number(await call(db, "(select remaining from public.subscriptions)", [])) / 1e6;
  const debit = (ref: string, n: number) => call(db, "public.charge_audio($1,$2,$3,repeat('a',64))", [MIA,n,ref]);
  assert.equal(await pay(), "unknown");
  assert.equal(await call(db, "public.save_subscription_checkout($1,'session1','creator','url')", [MIA]), "url");
  assert.equal(await call(db, "public.save_subscription_checkout($1,'session2','creator','url2')", [MIA]), "url");
  assert.equal(await pay({ netCents: 1 }), "mismatch");
  assert.equal(await pay(), "credited");
  assert.equal(await pay(), "duplicate");
  assert.equal(await left(), 400);
  assert.equal(await call(db, "public.reserve_machine($1,$2,'gpu',null,'g6e.xlarge',4,2800000,now(),10000000,16)", [LAUNCH_2,MIA]), "plan");
  assert.equal(await reserve(db, LAUNCH_1), "reserved");
  assert.equal(await reserve(db, LAUNCH_1), "already");
  assert.equal(await reserve(db, LAUNCH_2), "plan");
  await db.query("select public.machine_launched($1,'instance',now()-interval '2 hours')", [LAUNCH_1]);
  const charge = () => call(db,"public.charge_machine($1,(select launched_at+interval '1 hour' from public.machines where launch_id=$1))",[LAUNCH_1]);
  await charge();
  await charge();
  assert.equal(await left(), 340);
  assert.equal(await debit("take",5),"charged");
  assert.equal(await debit("take",5),"duplicate");
  assert.equal(await debit("expensive",336),"balance");
  assert.equal(await left(),335);
  await db.query("select public.refund_audio($1,'take')",[MIA]);
  await db.query("select public.refund_audio($1,'take')",[MIA]);
  assert.equal(await left(),340);
  const upgrade = () => call(db,"public.reserve_subscription_upgrade('sub1','creator',$1)",[paid.ends]);
  assert.equal(await upgrade(),true);
  assert.equal(await upgrade(),false);
  assert.equal(await pay({ isUpgrade:true, session:null, paymentId:"upgrade", plan:"creator", totalCents:3000, netCents:3000 }),"mismatch");
  assert.equal(await pay({ isUpgrade:true, session:null, paymentId:"upgrade", plan:"pro", totalCents:3000, netCents:3000 }),"credited");
  assert.equal(await left(),1140);
  assert.equal(await reserve(db,LAUNCH_2),"reserved");
  assert.equal(await debit("second",10),"charged");
  await db.exec("update public.subscriptions set starts_at=now()-interval '31 days',ends_at=now()-interval '1 day'");
  assert.equal(await debit("expired",1),"balance");
  assert.equal(await pay({ session:null, paymentId:"renewal",plan:"pro",totalCents:4900,netCents:4900 }),"credited");
  assert.equal(await left(),1200);
  const reverse = (kind: string, ref: string, cents: number | null = null) =>
    call(db, "public.reverse_subscription_payment('renewal',$1,$2,$3)", [kind,ref,cents]);
  assert.equal(await debit("before-dispute",100),"charged");
  assert.equal(await reverse("dispute-taken","case"),"applied");
  assert.equal(await left(),0);
  assert.equal(await reverse("refunded","partial",2450),"applied");
  assert.equal(await reverse("refunded","partial",2450),"duplicate");
  assert.equal(await reverse("dispute-restored","case"),"applied");
  assert.equal(await left(),500);
  assert.equal(await reverse("dispute-restored","early"),"applied");
  assert.equal(await reverse("dispute-taken","early"),"applied");
  assert.equal(await left(),500);
  assert.equal(await reverse("refunded","rest",2450),"applied");
  assert.equal(await left(),0);
  assert.equal(await balance(db),0);
  await db.close();
});

test("Studio allows four Blackwell machines and preserves prepaid dollars through cancellation", async () => {
  const db = await database();
  try {
    await db.query("update public.accounts set balance_micros=20000000 where user_id=$1", [MIA]);
    await call(db, "public.save_subscription_checkout($1,'studio_session','studio','url')", [MIA]);
    const now = Date.now();
    const payment = {
      session: "studio_session", plan: "studio", subscriptionId: "studio_sub", paymentId: "studio_payment",
      starts: new Date(now-86400000).toISOString(), ends: new Date(now+29*86400000).toISOString(),
      totalCents: 11900, netCents: 11900, customerId: "cus", cancelling: true,
    };
    assert.equal(await call(db,"public.apply_subscription_payment($1)",[JSON.stringify(payment)]),"credited");
    const blackwell = () => call(db,
      "public.reserve_machine(gen_random_uuid(),$1,'gpu',null,'g7e.2xlarge',8,5050000,now(),10000000,32)", [MIA]);
    for (let n = 0; n < 4; n++) assert.equal(await blackwell(), "reserved");
    assert.equal(await blackwell(), "plan");
    await db.exec("update public.machines set ended_at=now()");
    await db.exec("update public.subscriptions set starts_at=now()-interval '31 days',ends_at=now()-interval '1 day'");
    assert.equal(await blackwell(), "balance", "an overdue renewal cannot spend prepaid dollars");
    await db.exec("update public.subscriptions set status='cancelled'");
    assert.equal(await blackwell(), "reserved");
    assert.equal(await blackwell(), "reserved");
    assert.equal(await blackwell(), "cap");
    assert.equal(await balance(db),20000000);
  } finally {
    await db.close();
  }
});

async function creatorPeriod(db: PGlite) {
  const now = Date.now();
  const payment = {
    plan: "creator", session: "checkout", subscriptionId: "sub", customerId: "customer", paymentId: "payment",
    starts: new Date(now - 86_400_000).toISOString(), ends: new Date(now + 29 * 86_400_000).toISOString(),
    totalCents: 1900, netCents: 1900, cancelling: false,
  };
  await call(db, "public.save_subscription_checkout($1,'checkout','creator','url')", [MIA]);
  assert.equal(await call(db, "public.apply_subscription_payment($1)", [JSON.stringify(payment)]), "credited");
  return payment;
}

test("sync_subscription reports a status change once, apart from the status payments set", async () => {
  const db = await database();
  await creatorPeriod(db);
  const sync = async (status: string, cancelling = false) =>
    (await db.query<{ owner: string | null }>("select public.sync_subscription('sub',$1,$2) as owner", [status, cancelling])).rows[0]!.owner;
  assert.equal(await sync("active"), null, "a new subscription's first active is no change");
  assert.equal(await sync("active", true), MIA, "cancelling at the period's end is one");
  assert.equal(await sync("active", true), null, "a second webhook for it isn't");
  assert.equal(await sync("on_hold", true), MIA);
  assert.equal(await call(db, "(select status from public.subscriptions)", []), "on_hold", "the status is stored either way");
  // A renewal payment brings it back before Dodo's status webhook arrives.
  await db.exec("update public.subscriptions set status='active', cancelling=false");
  assert.equal(await sync("active"), MIA, "the recovery is still reported");
  assert.equal(await sync("active"), null);
  assert.equal(await call(db, "public.sync_subscription('other','active',false)", []), null, "an unknown subscription has no account");
  assert.equal(await call(db, "has_function_privilege('anon','public.sync_subscription(text,text,boolean)','execute')", []), false);
});

test("an audio refund cannot reopen spending after a payment reversal", async () => {
  const db = await database();
  try {
    await creatorPeriod(db);
    const debit = (name: string, cost: number) => call(db, "public.charge_audio($1,$2,$3,repeat('a',64))", [MIA, cost, name]);
    const refund = (name: string) => db.query("select public.refund_audio($1,$2)", [MIA, name]);
    const reverse = (kind: string, ref: string, cents?: number) =>
      call(db, "public.reverse_subscription_payment('payment',$1,$2,$3)", [kind, ref, cents ?? null]);
    const remaining = async () => Number(await call(db, "(select remaining from public.subscriptions)", [])) / 1e6;
    assert.equal(await debit("delivered", 198), "charged");
    assert.equal(await debit("first", 5), "charged");
    assert.equal(await reverse("dispute-taken", "case"), "applied");
    await refund("first");
    assert.equal(await remaining(), 0);
    assert.equal(await reserve(db, LAUNCH_1), "balance");
    assert.equal(await debit("during-dispute", 1), "balance");
    assert.equal(await reverse("dispute-restored", "case"), "applied");
    assert.equal(await remaining(), 202, "only delivered audio remains spent");

    assert.equal(await debit("second", 5), "charged");
    assert.equal(await reverse("refunded", "half", 950), "applied");
    await refund("second");
    await refund("second");
    assert.equal(await remaining(), 2, "only unused paid allowance becomes available");
    assert.equal(await debit("last", 2), "charged");
    assert.equal(await reverse("refunded", "rest", 950), "applied");
    await refund("last");
    assert.equal(await remaining(), 0);
    assert.equal(await debit("unfunded", 1), "balance");
    assert.equal(await reserve(db, LAUNCH_1), "balance");
  } finally {
    await db.close();
  }
});

test("late GPU observations debit each paid month once and respect a stop before renewal", async () => {
  const db = await database();
  try {
    const payment = await creatorPeriod(db);
    const boundary = Date.now() - 120_000;
    const at = (seconds: number) => new Date(boundary + seconds * 1000).toISOString();
    assert.equal(await reserve(db, LAUNCH_1), "reserved");
    await db.query("select public.machine_launched($1,'old',$2)", [LAUNCH_1, at(-120)]);
    await db.query("update public.machines set ended_at=$1 where launch_id=$2", [at(-60), LAUNCH_1]);
    assert.equal(await reserve(db, LAUNCH_2), "reserved");
    await db.query("select public.machine_launched($1,'live',$2)", [LAUNCH_2, at(-60)]);
    await db.query("update public.subscriptions set ends_at=$1", [at(0)]);
    const renewal = { ...payment, session: null, paymentId: "next", starts: at(0) };
    const pay = () => call(db, "public.apply_subscription_payment($1)", [JSON.stringify(renewal)]);
    assert.equal(await pay(), "credited");
    assert.equal(await pay(), "duplicate");
    for (const id of [LAUNCH_1, LAUNCH_2]) {
      const until = id === LAUNCH_1 ? at(-60) : at(60);
      for (let i = 0; i < 2; i++) await db.query("select public.charge_machine($1,$2)", [id, until]);
    }
    assert.equal(Number(await call(db, "(select remaining from public.subscription_periods)", [])), 398e6);
    assert.equal(Number(await call(db, "(select remaining from public.subscriptions)", [])), 399e6);
    const entries = await db.query<{ amount: string }>(
      "select sum(amount) as amount from public.credit_entries where kind='gpu' group by starts_at order by starts_at");
    assert.deepEqual(entries.rows.map(row => Number(row.amount)), [-2e6, -1e6]);
  } finally {
    await db.close();
  }
});

test("a late subscription webhook leaves an existing prepaid reservation on its dollar rate", async () => {
  const db = await database();
  try {
    await db.query("update public.accounts set balance_micros=20000000 where user_id=$1", [MIA]);
    assert.equal(await reserve(db, LAUNCH_1), "reserved");
    await db.query("select public.machine_launched($1,'prepaid',now()-interval '2 hours')", [LAUNCH_1]);
    await creatorPeriod(db); // starts yesterday, but recorded after this launch
    const charge = () => call(db, "public.charge_machine($1,(select launched_at+interval '1 hour' from public.machines where launch_id=$1))", [LAUNCH_1]);
    assert.equal(Number(await charge()), 18_610_000);
    assert.equal(Number(await charge()), 18_610_000);
    assert.equal(Number(await call(db, "(select remaining from public.subscriptions)", [])), 400_000_000);
    const adopt = (id: string) => call(db, "public.adopt_machine($1,'lost',$2,'gpu',null,'g6.xlarge',4,1390000,now(),now())", [id, MIA]);
    assert.equal(await adopt(LAUNCH_1), "open");
    assert.equal(await adopt(LAUNCH_2), "unfunded", "no subscription rate can be inferred for a missing row");
  } finally {
    await db.close();
  }
});

test("audio without a plan is charged to prepaid dollars once, and a failed take's dollars come back", async () => {
  const db = await database();
  try {
    await db.query("update public.accounts set balance_micros=250000 where user_id=$1", [MIA]);
    const debit = (ref: string, micros: number | null = 100_000) => call(db, "public.charge_audio($1,5,$2,repeat('a',64),$3)", [MIA, ref, micros]);
    const refund = (ref: string) => db.query("select public.refund_audio($1,$2)", [MIA, ref]);
    const complete = (ref: string) => call(db, "public.complete_audio($1,$2)", [MIA, ref]);
    assert.equal(await debit("kept"), "charged");
    assert.equal(await debit("kept"), "duplicate");
    assert.equal(await debit("failed"), "charged");
    assert.equal(await balance(db), 50_000);
    assert.equal(await debit("too-much"), "balance", "a clip never takes the balance below zero");
    assert.equal(await debit("free", 0), "balance");
    assert.equal(await complete("kept"), true);
    await refund("kept");
    await creatorPeriod(db);
    await refund("failed");
    await refund("failed");
    assert.equal(await complete("kept"), true);
    assert.equal(await complete("failed"), false, "a refunded take is never served");
    assert.equal(await balance(db), 150_000, "dollars return to the balance even after the customer chose a plan");
    assert.equal(Number(await call(db, "(select remaining from public.subscriptions)", [])), 400_000_000);
    const entries = await db.query<{ kind: string; amount_micros: string | number }>("select kind, amount_micros from public.balance_entries order by id");
    assert.deepEqual(entries.rows.map((row) => [row.kind, Number(row.amount_micros)]), [["audio", -100_000], ["audio", -100_000], ["audio-refund", 100_000]]);
    assert.equal(await debit("plan"), "charged");
    assert.equal(Number(await call(db, "(select remaining from public.subscriptions)", [])), 395_000_000, "a plan pays in credits");
    assert.equal(await balance(db), 150_000);
    await db.exec("update public.subscriptions set status='cancelled',starts_at=now()-interval '2 days',ends_at=now()-interval '1 day'");
    assert.equal(await call(db, "public.charge_audio($1,5,'old-server',repeat('a',64))", [MIA]), "prepaid", "a server from before this still works while it's replaced");
    assert.equal(await balance(db), 150_000);
  } finally {
    await db.close();
  }
});

test("audio debits survive a restart and only unfinished attempts can be refunded", async () => {
  const db = await database();
  try {
    await creatorPeriod(db);
    const debit = (ref: string) => call(db, "public.charge_audio($1,5,$2,repeat('a',64))", [MIA,ref]);
    const refund = (ref: string) => db.query("select public.refund_audio($1,$2)", [MIA,ref]);
    const attempts = () => call(db, "(select count(*) from public.pending_audio)", []);
    assert.equal(await debit("lost"), "charged");
    assert.equal(await debit("saved"), "charged");
    assert.equal(Number(await attempts()), 2);
    const complete = (ref: string) => call(db, "public.complete_audio($1,$2)", [MIA, ref]);
    assert.equal(await complete("saved"), true);
    assert.equal(await complete("saved"), true, "confirmation can be retried");
    await refund("saved");
    await refund("lost");
    await refund("lost");
    assert.equal(await complete("lost"), false, "a late write cannot publish a refunded take");
    assert.equal(await complete("unknown"), false);
    assert.equal(await complete("saved"), true);
    assert.equal(Number(await attempts()), 0);
    assert.equal(Number(await call(db, "(select remaining from public.subscriptions)", [])), 395_000_000);
    assert.equal(await debit("lost"), "duplicate");
  } finally {
    await db.close();
  }
});

test("remote MCP binds consent, redirects and PKCE, rotates refresh tokens and respects Devices revocation", async () => {
  const db = await database();
  try {
    const issuer = "https://rendr.example";
    const resource = issuer + "/mcp";
    const auth = new McpOAuth(issuer, newSecret(), {
      async authorizeMcp(g) {
        await db.query("insert into public.mcp_grants(user_id,code_hash,client_id,client_name,redirect_uri,resource,challenge) values($1,$2,$3,$4,$5,$6,$7)",
          [g.user_id,g.code_hash,g.client_id,g.client_name,g.redirect_uri,g.resource,g.challenge]);
      },
      async exchangeMcp(p) {
        return (await db.query<{ok:boolean}>("select public.mcp_exchange($1,$2,$3,$4,$5,$6,$7) as ok",
          [p.p_client,p.p_resource,p.p_hash,p.p_redirect,p.p_challenge,p.p_access,p.p_refresh])).rows[0]!.ok;
      },
    });
    const identity = (token: string, audience = resource) => call(db, "public.mcp_identity($1,$2)", [sha256(token),audience]);
    const connection = async (token: string) => (await db.query<{ user_id: string; client_name: string }>(
      "select * from public.mcp_connection($1,$2)", [sha256(token), resource])).rows;
    assert.equal(mcpResource(issuer).resource, resource);
    assert.deepEqual(mcpMetadata(issuer).code_challenge_methods_supported, ["S256"]);
    for (const uri of ["https://example.net/callback", "http://localhost.evil/callback", "http://localhost:3333/callback?redirect=x", "http://localhost:9000/other"]) {
      assert.equal(auth.register({ redirect_uris: [uri] }).status, 400);
    }
    const { client_id } = await auth.register({ client_name: "Codex", redirect_uris: ["http://127.0.0.1/callback"] }).json();
    const verifier = newSecret();
    const redirect_uri = "http://127.0.0.1:4832/callback";
    const params = { client_id, redirect_uri, resource, state: "random state +", response_type: "code", code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url") };
    for (const bad of [{ resource: issuer }, { client_id: client_id + "a" }, { redirect_uri: "http://localhost:4832/callback" },
      { code_challenge_method: "plain" }, { scope: "admin" }]) assert.equal(auth.inspect(new URLSearchParams({ ...params, ...bad } as Record<string, string>)), undefined);
    const query = new URLSearchParams(params);
    const denied = new URL(await auth.decide(query, MIA, false));
    assert.equal(denied.searchParams.get("error"), "access_denied");
    assert.equal(denied.searchParams.get("state"), params.state);
    assert.equal(Number(await call(db,"(select count(*) from public.mcp_grants)",[])), 0);
    const authorize = async () => {
      const target = new URL(await auth.decide(query, MIA, true));
      assert.equal(target.searchParams.get("iss"), issuer);
      assert.equal(target.searchParams.get("state"), params.state);
      return target.searchParams.get("code")!;
    };
    const exchange = (code: string, overrides = {}) => auth.token(new URLSearchParams({
      client_id, redirect_uri, code, grant_type: "authorization_code", code_verifier: verifier, resource, ...overrides,
    }));
    const refresh = (token: string) => auth.token(new URLSearchParams({ client_id, grant_type: "refresh_token", refresh_token: token, resource }));
    const code = await authorize();
    assert.equal((await exchange(code, { code_verifier: newSecret() })).status, 400);
    assert.equal((await exchange(code, { redirect_uri: "http://127.0.0.1:4000/callback" })).status, 400);
    const pair = await (await exchange(code)).json();
    assert.equal((await exchange(code)).status, 400);
    assert.equal(await identity(pair.access_token), MIA);
    assert.deepEqual(await connection(pair.access_token), [{ user_id: MIA, client_name: "Codex" }], "names the agent that registered");
    assert.deepEqual(await connection(pair.refresh_token), []);
    assert.equal(await identity(pair.access_token, issuer), null);
    assert.equal(await identity(pair.refresh_token), null);
    await db.exec("update public.mcp_grants set access_until=now()-interval '1 minute'");
    assert.equal(await identity(pair.access_token), null);
    const rotated = await (await refresh(pair.refresh_token)).json();
    assert.equal(await identity(rotated.access_token), MIA);
    assert.equal((await refresh(pair.refresh_token)).status, 400);
    assert.equal(await identity(rotated.access_token), null, "detected reuse revokes this connection");
    const other = await (await exchange(await authorize())).json();
    assert.equal(await identity(other.access_token), MIA);
    await db.exec("update public.api_keys set revoked_at=now()");
    assert.equal(await identity(other.access_token), null);
    assert.deepEqual(await connection(other.access_token), [], "a revoked connection isn't named");
    assert.equal((await refresh(other.refresh_token)).status, 400);
    const stale = await authorize();
    await db.exec("update public.mcp_grants set code_until=now()-interval '1 minute'");
    assert.equal((await exchange(stale)).status, 400);
    assert.equal(await call(db, "has_function_privilege('anon','public.mcp_identity(text,text)','execute')", []), false);
    assert.equal(await call(db, "has_function_privilege('anon','public.mcp_connection(text,text)','execute')", []), false);

    const expired = await (await exchange(await authorize())).json();
    const expiring = await (await refresh(expired.refresh_token)).json();
    await db.query("update public.mcp_grants set refresh_until=now()-interval '1 minute' where refresh_hash=$1", [sha256(expiring.refresh_token)]);
    const active = await (await exchange(await authorize())).json();
    const latest = await (await refresh(active.refresh_token)).json();
    await db.exec("update public.mcp_grants set code_until=now()-interval '1 minute' where device_id is not null");
    const pending = await authorize();
    await db.query("insert into public.api_keys(user_id,key_hash,name,revoked_at) values($1,'cli-key','CLI',now())", [MIA]);
    assert.equal(await call(db, "has_function_privilege('authenticated','public.prune_mcp_connections()','execute')", []), false);
    assert.equal(await call(db, "has_function_privilege('service_role','public.prune_mcp_connections()','execute')", []), true);
    await db.exec("select public.prune_mcp_connections(); select public.prune_mcp_connections();");
    assert.equal(Number(await call(db, "(select count(*) from public.mcp_grants)", [])), 2);
    assert.equal(Number(await call(db, "(select count(*) from public.api_keys)", [])), 2);
    assert.equal(Number(await call(db, "(select count(*) from public.mcp_used_refresh)", [])), 1);
    assert.equal(await identity(latest.access_token), MIA);
    assert.equal((await exchange(pending)).status, 200);
    assert.equal((await refresh(active.refresh_token)).status, 400);
    assert.equal(await identity(latest.access_token), null, "cleanup retained replay protection");
  } finally {
    await db.close();
  }
});

test("a paid Dodo upgrade can restart the billing month without resetting usage or detaching refunds", async () => {
  const db = await database();
  try {
    const day = 86400000;
    const now = Date.now();
    const at = (days: number) => new Date(now + days * day).toISOString();
    const pay = (data: object) => call(db, "public.apply_subscription_payment($1)", [JSON.stringify(data)]);
    const left = async () => Number(await call(db, "(select remaining from public.subscriptions)", [])) / 1e6;
    const initial = {
      session: "checkout", subscriptionId: "sub", customerId: "customer", paymentId: "first", plan: "creator",
      starts: at(-15), ends: at(15), totalCents: 2242, netCents: 1900, cancelling: false, isUpgrade: false,
    };
    const change = {
      ...initial, session: null, paymentId: "upgrade", plan: "pro", isUpgrade: true,
      starts: at(0), ends: at(31), totalCents: 3540, netCents: 3000,
    };
    await call(db, "public.save_subscription_checkout($1,'checkout','creator','url')", [MIA]);
    assert.equal(await pay(initial), "credited");
    assert.equal(await call(db, "public.charge_audio($1,5,'take',repeat('a',64))", [MIA]), "charged");
    assert.equal(await pay({ ...change, isUpgrade: false }), "mismatch");
    assert.equal(await pay({ ...change, netCents: 4900 }), "mismatch");
    assert.equal(await pay({ ...change, customerId: "someone-else" }), "mismatch");
    assert.equal(await pay({ ...change, ends: at(14) }), "stale");
    assert.equal(await left(), 395);
    assert.equal(await pay(change), "credited");
    assert.equal(await pay(change), "duplicate");
    assert.equal(await left(), 1195);
    assert.equal(await call(db, "(select starts_at=$1 and ends_at=$2 from public.subscriptions)", [initial.starts, change.ends]), true);
    assert.equal(await call(db, "public.reserve_subscription_upgrade('sub','pro',$1)", [change.ends]), true);
    assert.equal(await call(db, "public.reverse_subscription_payment('first','refunded','refund',1121)", []), "applied");
    assert.equal(await left(), 995);
    assert.equal(await call(db, "(select count(*)::int from public.subscription_periods)", []), 0);
    await db.exec("update public.subscriptions set ends_at=now()-interval '1 hour'");
    assert.equal(await pay({ ...change, plan: "studio", paymentId: "late", netCents: 7000, totalCents: 7000 }), "mismatch");
  } finally {
    await db.close();
  }
});

test("legacy upgrade payloads still work and delayed upgrades carry reversals from the expiry gap", async () => {
  const db = await database();
  try {
    const now = Date.now();
    const at = (days: number) => new Date(now + days * 86400000).toISOString();
    const initial = {
      session: "checkout", subscriptionId: "sub", customerId: "customer", paymentId: "first", plan: "creator",
      starts: at(-27), ends: at(3), totalCents: 1900, netCents: 1900, cancelling: false,
    };
    const pay = (data: object) => call(db, "public.apply_subscription_payment($1)", [JSON.stringify({ ...initial, ...data })]);
    await call(db, "public.save_subscription_checkout($1,'checkout','creator','url')", [MIA]);
    assert.equal(await pay({}), "credited");
    const legacy = { session: null, paymentId: "upgrade", plan: "pro", totalCents: 3000, netCents: 3000 };
    assert.equal(await pay({ ...legacy, isUpgrade: false }), "mismatch");
    assert.equal(await pay(legacy), "credited");
    assert.equal(await call(db, "public.charge_audio($1,5,'attempt',repeat('a',64))", [MIA]), "charged");
    await db.query("update public.subscriptions set ends_at=$1", [at(-1)]);
    const refund = () => call(db, "public.reverse_subscription_payment('first','refunded','half',950)", []);
    assert.equal(await refund(), "applied");
    await db.query("select public.refund_audio($1,'attempt')", [MIA]);
    assert.equal(await call(db, "public.charge_audio($1,1,'expired',repeat('a',64))", [MIA]), "balance");
    assert.equal(await pay({
      session: null, paymentId: "second", plan: "studio", totalCents: 7000, netCents: 7000,
      isUpgrade: true, starts: at(-2), ends: at(28),
    }), "credited");
    assert.equal(await refund(), "duplicate");
    assert.equal(Number(await call(db, "(select remaining from public.subscriptions)", [])), 2800e6);
  } finally {
    await db.close();
  }
});

test("a rupee plan is paid, upgraded and renewed only in rupees, at the rupee prices and credits", async () => {
  const db = await database();
  try {
    const now = Date.now();
    const at = (days: number) => new Date(now + days * 86400000).toISOString();
    const left = async () => Number(await call(db, "(select remaining from public.subscriptions)", [])) / 1e6;
    const first = {
      session: "checkout", subscriptionId: "sub", customerId: "customer", paymentId: "first", plan: "creator", currency: "INR",
      starts: at(-1), ends: at(29), totalCents: 100182, netCents: 84900, cancelling: false, isUpgrade: false,
    };
    const pay = (data: object) => call(db, "public.apply_subscription_payment($1)", [JSON.stringify({ ...first, ...data })]);
    assert.equal(await call(db, "public.save_subscription_checkout($1,'checkout','creator','url')", [MIA]), "url");
    assert.equal(await pay({ netCents: 1900 }), "mismatch", "the dollar price in rupees");
    assert.equal(await pay({ currency: "EUR", netCents: 1800 }), "mismatch", "a currency without prices");
    assert.equal(await pay({}), "credited");
    assert.equal(await call(db, "(select currency from public.subscriptions)", []), "INR");
    assert.equal(await left(), 300);
    assert.equal(await call(db, "public.reserve_machine(gen_random_uuid(),$1,'gpu',null,'g6e.xlarge',4,2800000,now(),10000000,16)", [MIA]), "plan");
    const upgrade = { session: null, paymentId: "upgrade", plan: "pro", isUpgrade: true };
    assert.equal(await pay({ ...upgrade, currency: "USD", netCents: 3000 }), "mismatch");
    assert.equal(await pay({ ...upgrade, netCents: 125000 }), "credited");
    assert.equal(await left(), 800);
    const renewal = { session: null, paymentId: "renewal", plan: "pro", isUpgrade: false, starts: at(29), ends: at(59) };
    await db.exec("update public.subscriptions set starts_at=now()-interval '31 days',ends_at=now()-interval '1 day'");
    assert.equal(await pay({ ...renewal, starts: at(-1), ends: at(29), currency: "USD", netCents: 4900 }), "mismatch");
    assert.equal(await pay({ ...renewal, starts: at(-1), ends: at(29), netCents: 209900 }), "credited");
    assert.equal(await left(), 800);
  } finally {
    await db.close();
  }
});

test("the skills are bought once at $29 in dollars, through rendr's checkout, and a full refund or open dispute takes them back", async () => {
  const db = await database();
  try {
    const owns = async () => (await db.query<{ owns: boolean }>(
      "select exists(select from public.skills_purchases where user_id=$1 and refunded_cents<amount_cents and dispute_id is null) as owns", [MIA],
    )).rows[0]!.owns;
    const checkout = (session: string, url: string) => call(db, "public.save_skills_checkout($1,$2,$3)", [MIA, session, url]);
    const paid = { paymentId: "pay_skills", session: "skills_1", currency: "USD", totalCents: 3190, netCents: 2900 };
    const pay = (change: object = {}) => call(db, "public.apply_skills_payment($1)", [JSON.stringify({ ...paid, ...change })]);
    const reverse = (kind: string, event: string, cents: number | null = null, payment = "pay_skills") =>
      call(db, "public.reverse_skills_payment($1,$2,$3,$4)", [payment, kind, event, cents]);

    assert.equal(await pay(), "unknown", "no checkout of rendr's");
    assert.equal(await checkout("skills_1", "url_1"), "url_1");
    assert.equal(await checkout("skills_2", "url_2"), "url_1", "one checkout at a time, handed out again");
    assert.equal(await pay({ netCents: 1900 }), "mismatch", "not the price");
    assert.equal(await pay({ currency: "INR", totalCents: 290000, netCents: 290000 }), "mismatch", "dollars everywhere");
    assert.equal(await owns(), false);
    assert.equal(await pay(), "credited");
    assert.equal(await pay(), "duplicate");
    assert.equal(await pay({ paymentId: "another" }), "mismatch", "a checkout is paid once");
    assert.equal(await owns(), true);
    assert.equal(await checkout("skills_3", "url_3"), null, "nothing to buy once owned");

    assert.equal(await reverse("refunded", "partial", 1000), "applied");
    assert.equal(await reverse("refunded", "partial", 1000), "duplicate");
    assert.equal(await owns(), true, "a partial refund keeps them");
    assert.equal(await reverse("dispute-taken", "case"), "applied");
    assert.equal(await owns(), false, "not while disputed");
    assert.equal(await reverse("dispute-restored", "case"), "applied");
    assert.equal(await owns(), true);
    assert.equal(await reverse("dispute-restored", "early"), "applied");
    assert.equal(await reverse("dispute-taken", "early"), "applied");
    assert.equal(await owns(), true, "a dispute settled before its opening arrives takes nothing");
    assert.equal(await reverse("refunded", "rest"), "applied");
    assert.equal(await owns(), false, "refunded in full");
    assert.equal(await reverse("refunded", "none", null, "other"), "unknown");
    assert.equal(await reverse("refunded", "zero", 0), "mismatch");

    // Bought again after the refund, then a second checkout paid as well: recorded, and someone refunds one.
    assert.equal(await checkout("skills_4", "url_4"), "url_4");
    await db.exec("update public.skills_checkouts set created_at=now()-interval '20 minutes' where session_id='skills_4'");
    assert.equal(await checkout("skills_5", "url_5"), "url_5", "an old unpaid checkout isn't handed out again");
    assert.equal(await pay({ paymentId: "again", session: "skills_4" }), "credited");
    assert.equal(await pay({ paymentId: "twice", session: "skills_5" }), "twice");
    assert.equal(await owns(), true);
    for (const fn of ["save_skills_checkout(uuid,text,text)", "apply_skills_payment(jsonb)", "reverse_skills_payment(text,text,text,bigint)"]) {
      assert.equal(await call(db, `has_function_privilege('anon','public.${fn}','execute')`, []), false, fn);
    }
  } finally {
    await db.close();
  }
});
