import assert from "node:assert/strict";
import { test } from "node:test";

import { DEVICE_LOGIN_MS, formatUsd, normalizeUserCode, POLL_SECONDS, sha256, SIGN_INS_PER_ADDRESS } from "@rendr/core";

import { FakeClock } from "../cloud/fakes.ts";
import { accountServices } from "./fakes.ts";

const MIA = { id: "user-mia", email: "mia@example.com" };

test("a sign-in shows a short code, and its key goes to the command once it's approved", async () => {
  const clock = new FakeClock();
  const { logins, keys, store } = accountServices(clock);

  const start = await logins.start("rendr on studio-mac");
  assert.match(start.userCode, /^[B-DF-HJ-NP-TV-XZ]{4}-[B-DF-HJ-NP-TV-XZ]{4}$/);
  assert.equal(start.intervalSeconds, POLL_SECONDS);
  assert.equal(start.expiresAt, clock.now() + DEVICE_LOGIN_MS);
  // Only the code's hash is stored.
  assert.ok(store.logins.has(sha256(start.deviceCode)));
  assert.ok(![...store.logins.values()].some((login) => JSON.stringify(login).includes(start.deviceCode)));

  assert.deepEqual(await logins.poll(start.deviceCode), { status: "pending" });
  assert.deepEqual(await logins.describe(start.userCode.toLowerCase().replace("-", " ")), {
    userCode: start.userCode,
    client: "rendr on studio-mac",
    status: "pending",
    requestedFrom: undefined,
    startedAt: clock.now(),
  });

  assert.equal(await logins.approve(start.userCode, MIA, { typedCode: start.userCode }), "approved");
  assert.equal(await logins.approve(start.userCode, MIA, { typedCode: start.userCode }), "already-decided");
  clock.time += POLL_SECONDS * 1000;
  const approved = await logins.poll(start.deviceCode);
  assert.equal(approved.status, "approved");
  assert.ok(approved.status === "approved");
  assert.deepEqual(approved.account, { userId: MIA.id, email: MIA.email, balanceMicros: 0 });
  assert.match(approved.token, /^rendr_[A-Za-z0-9_-]{43}$/);

  // The key works, and is named after what signed in.
  const key = await keys.authenticate(`Bearer ${approved.token}`);
  assert.equal(key?.userId, MIA.id);
  assert.equal(key?.name, "rendr on studio-mac");

  // A second poll, or another command with a copy of the code, gets nothing.
  clock.time += POLL_SECONDS * 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "expired" });
  assert.equal((await keys.list(MIA.id)).length, 1);
});

test("polling faster than asked is told to slow down", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  const start = await logins.start("rendr");
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "pending" });
  clock.time += 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "slow_down" });
  clock.time += (POLL_SECONDS - 1) * 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "pending" });
});

test("a denied sign-in gives no key, and can't be approved afterwards", async () => {
  const clock = new FakeClock();
  const { logins, store } = accountServices(clock);
  const start = await logins.start("rendr");
  assert.equal(await logins.deny(start.userCode), "denied");
  assert.equal(await logins.approve(start.userCode, MIA, { typedCode: start.userCode }), "already-decided");
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "denied" });
  assert.equal(store.keys.size, 0);
  assert.equal(store.accounts.size, 0);
});

test("a code expires unapproved; once approved, the command gets more time to collect its key", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);

  const late = await logins.start("rendr");
  clock.time += DEVICE_LOGIN_MS;
  assert.equal(await logins.approve(late.userCode, MIA, { typedCode: late.userCode }), "expired");
  assert.deepEqual(await logins.poll(late.deviceCode), { status: "expired" });

  const slow = await logins.start("rendr");
  clock.time += DEVICE_LOGIN_MS - 60_000;
  assert.equal(await logins.approve(slow.userCode, MIA, { typedCode: slow.userCode }), "approved");
  clock.time += DEVICE_LOGIN_MS - 60_000; // An agent runs `rendr login` again a while later.
  assert.equal((await logins.poll(slow.deviceCode)).status, "approved");
});

test("old sign-ins are cleared out when a new one starts", async () => {
  const clock = new FakeClock();
  const { logins, store } = accountServices(clock);
  await logins.start("rendr");
  clock.time += DEVICE_LOGIN_MS + 1;
  await logins.start("rendr");
  assert.equal(store.logins.size, 1);
});

test("the client's name is cleaned up before the approval page shows it", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  const start = await logins.start(`  rendr\u0000 on\n${"x".repeat(200)}‮ `);
  const view = await logins.describe(start.userCode);
  assert.equal(view?.client, `rendr on ${"x".repeat(71)}`);
  const empty = await logins.start("\u0007");
  assert.equal((await logins.describe(empty.userCode))?.client, "rendr");
});

test("codes are read the way people type them", () => {
  assert.equal(normalizeUserCode("bcdf-ghjk"), "BCDF-GHJK");
  assert.equal(normalizeUserCode(" BCDF GHJK "), "BCDF-GHJK");
  assert.equal(normalizeUserCode("BCDFGHJK"), "BCDF-GHJK");
  assert.equal(normalizeUserCode("BCDF-GHJA"), undefined); // vowels are never in a code
  assert.equal(normalizeUserCode("BCDF-GHJ"), undefined);
  assert.equal(normalizeUserCode(""), undefined);
});

test("keys: a revoked key or a malformed header is no key, and use is recorded at most hourly", async () => {
  const clock = new FakeClock();
  const { keys, store } = accountServices(clock);
  const { token, key } = await keys.create(MIA.id, "rendr on studio-mac");
  assert.equal(key.keyHash, sha256(token));

  assert.equal(await keys.authenticate(undefined), undefined);
  assert.equal(await keys.authenticate(token), undefined); // without "Bearer"
  assert.equal(await keys.authenticate(`Bearer ${token}x`), undefined);
  assert.equal(await keys.authenticate(`Basic ${token}`), undefined);

  assert.equal((await keys.authenticate(`Bearer ${token}`))?.id, key.id);
  const firstUse = store.keys.get(key.id)?.lastUsedAt;
  assert.equal(firstUse, clock.now());
  clock.time += 60_000;
  await keys.authenticate(`Bearer ${token}`);
  assert.equal(store.keys.get(key.id)?.lastUsedAt, firstUse);
  clock.time += 60 * 60_000;
  await keys.authenticate(`Bearer ${token}`);
  assert.equal(store.keys.get(key.id)?.lastUsedAt, clock.now());

  assert.equal(await keys.revoke(key.id, "someone-else"), false);
  assert.equal(await keys.revoke(key.id, MIA.id), true);
  assert.equal(await keys.revoke(key.id, MIA.id), false);
  assert.equal(await keys.authenticate(`Bearer ${token}`), undefined);
  assert.deepEqual(await keys.list(MIA.id), []);
});

test("dollars are shown to the cent, never more than the balance holds", () => {
  assert.equal(formatUsd(0), "$0.00");
  assert.equal(formatUsd(10_000_000), "$10.00");
  assert.equal(formatUsd(9_999_999), "$9.99");
  assert.equal(formatUsd(1_234_567_890), "$1,234.56");
  assert.equal(formatUsd(1_403), "$0.00");
  assert.equal(formatUsd(-1), "-$0.01");
  assert.equal(formatUsd(-2_500_000), "-$2.50");
});

test("one click approves only from the address the sign-in came from; elsewhere the person types the code", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  const start = await logins.start("rendr on studio-mac", "203.0.113.7");
  assert.equal((await logins.describe(start.userCode))?.requestedFrom, "203.0.113.7");

  // Someone sent this link to a person on another network: clicking isn't enough.
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "198.51.100.1" }), "needs-code");
  const wrong = start.userCode === "BCDF-GHJK" ? "BCDF-GHJL" : "BCDF-GHJK";
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "198.51.100.1", typedCode: wrong }), "needs-code");
  assert.equal(await logins.approve(start.userCode, MIA), "needs-code"); // address unknown
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "198.51.100.1", typedCode: start.userCode.toLowerCase() }), "approved");

  const same = await logins.start("rendr on studio-mac", "203.0.113.7");
  assert.equal(await logins.approve(same.userCode, MIA, { approverAddress: "203.0.113.7" }), "approved");

  const unknown = await logins.start("rendr");
  assert.equal(await logins.approve(unknown.userCode, MIA, { approverAddress: "203.0.113.7" }), "needs-code");
});

test("an address can start only so many sign-ins at a time", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  for (let i = 0; i < SIGN_INS_PER_ADDRESS; i++) await logins.start("rendr", "203.0.113.7");
  await assert.rejects(logins.start("rendr", "203.0.113.7"), /Too many sign-ins.*Wait 10 minutes/);
  await logins.start("rendr", "198.51.100.1"); // another address is fine
  clock.time += DEVICE_LOGIN_MS + 1;
  await logins.start("rendr", "203.0.113.7");
});

test("a failure while making the key leaves the sign-in approved, and two polls at once give out one key", async () => {
  const clock = new FakeClock();
  const { logins, keys, store } = accountServices(clock);
  const start = await logins.start("rendr");
  await logins.approve(start.userCode, MIA, { typedCode: start.userCode });

  const create = keys.create.bind(keys);
  keys.create = async () => {
    throw new Error("database is down");
  };
  await assert.rejects(logins.poll(start.deviceCode), /database is down/);
  keys.create = create;
  clock.time += POLL_SECONDS * 1000;
  assert.equal((await logins.poll(start.deviceCode)).status, "approved");

  const racing = await logins.start("rendr");
  await logins.approve(racing.userCode, MIA, { typedCode: racing.userCode });
  const results = await Promise.all([logins.poll(racing.deviceCode), logins.poll(racing.deviceCode)]);
  assert.deepEqual(results.map((result) => result.status).sort(), ["approved", "expired"]);
  // Two keys were made, and the loser's is revoked: one key for this sign-in, plus the first one's.
  assert.equal((await keys.list(MIA.id)).length, 2);
  assert.equal([...store.keys.values()].filter((key) => key.revokedAt !== undefined).length, 1);
});
