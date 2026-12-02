import assert from "node:assert/strict";
import { test } from "node:test";

import { API_KEY_PREFIX, DEVICE_LOGIN_MS, formatUsd, networkOf, newSecret, normalizeUserCode, POLL_SECONDS, sha256, SIGN_INS_PER_ADDRESS } from "@rendr/core";

import { FakeClock } from "../cloud/fakes.ts";
import { accountServices } from "./fakes.ts";

const MIA = { id: "user-mia", email: "mia@example.com" };

/** A key as the command makes it, and the hash it sends. */
function commandKey() {
  const token = API_KEY_PREFIX + newSecret();
  return { token, hash: sha256(token) };
}
const KEY = commandKey().hash;

test("a sign-in shows a short code, and the command's own key works once it's approved", async () => {
  const clock = new FakeClock();
  const { logins, keys, store } = accountServices(clock);
  const key = commandKey();

  const start = await logins.start("rendr on studio-mac", key.hash);
  assert.match(start.userCode, /^[B-DF-HJ-NP-TV-XZ]{4}-[B-DF-HJ-NP-TV-XZ]{4}$/);
  assert.equal(start.intervalSeconds, POLL_SECONDS);
  assert.equal(start.expiresAt, clock.now() + DEVICE_LOGIN_MS);
  // Only the code's hash is stored.
  assert.ok(store.logins.has(sha256(start.deviceCode)));
  assert.ok(![...store.logins.values()].some((login) => JSON.stringify(login).includes(start.deviceCode)));

  assert.deepEqual(await logins.poll(start.deviceCode), { status: "pending" });
  assert.equal(await keys.authenticate(`Bearer ${key.token}`), undefined); // not yet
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
  assert.deepEqual(approved, { status: "approved", account: { userId: MIA.id, email: MIA.email, balanceMicros: 0 } });

  // The key works, and is named after what signed in.
  const found = await keys.authenticate(`Bearer ${key.token}`);
  assert.equal(found?.userId, MIA.id);
  assert.equal(found?.name, "rendr on studio-mac");

  // The answer holds no secret, so it's given again (an answer lost on the way is asked for again), and the
  // key isn't added twice.
  clock.time += POLL_SECONDS * 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), approved);
  assert.equal((await keys.list(MIA.id)).length, 1);
  assert.equal(store.logins.get(sha256(start.deviceCode))?.status, "used");

  // Until it expires.
  clock.time += DEVICE_LOGIN_MS;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "expired" });
});

test("a sign-in needs the hash of the command's key", async () => {
  const { logins } = accountServices(new FakeClock());
  for (const bad of ["", "abc", "A".repeat(64), "rendr_" + "a".repeat(43)]) await assert.rejects(logins.start("rendr", bad), /keyHash must be the SHA-256/);
});

test("a key revoked after its sign-in was approved isn't given back by polling again", async () => {
  const clock = new FakeClock();
  const { logins, keys } = accountServices(clock);
  const start = await logins.start("rendr", KEY);
  await logins.approve(start.userCode, MIA, { typedCode: start.userCode });
  assert.equal((await logins.poll(start.deviceCode)).status, "approved");
  const [key] = await keys.list(MIA.id);
  assert.ok(key);
  await keys.revoke(key.id, MIA.id);
  clock.time += POLL_SECONDS * 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "expired" });
  assert.deepEqual(await keys.list(MIA.id), []);
});

test("polling faster than asked is told to slow down", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  const start = await logins.start("rendr", KEY);
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "pending" });
  clock.time += 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "slow_down" });
  clock.time += (POLL_SECONDS - 1) * 1000;
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "pending" });
});

test("a denied sign-in gives no key, and can't be approved afterwards", async () => {
  const clock = new FakeClock();
  const { logins, store } = accountServices(clock);
  const start = await logins.start("rendr", KEY);
  assert.equal(await logins.deny(start.userCode), "denied");
  assert.equal(await logins.approve(start.userCode, MIA, { typedCode: start.userCode }), "already-decided");
  assert.deepEqual(await logins.poll(start.deviceCode), { status: "denied" });
  assert.equal(store.keys.size, 0);
  assert.equal(store.accounts.size, 0);
});

test("a code expires unapproved; once approved, the command gets more time to collect its key", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);

  const late = await logins.start("rendr", KEY);
  clock.time += DEVICE_LOGIN_MS;
  assert.equal(await logins.approve(late.userCode, MIA, { typedCode: late.userCode }), "expired");
  assert.deepEqual(await logins.poll(late.deviceCode), { status: "expired" });

  const slow = await logins.start("rendr", KEY);
  clock.time += DEVICE_LOGIN_MS - 60_000;
  assert.equal(await logins.approve(slow.userCode, MIA, { typedCode: slow.userCode }), "approved");
  clock.time += DEVICE_LOGIN_MS - 60_000; // An agent runs `rendr login` again a while later.
  assert.equal((await logins.poll(slow.deviceCode)).status, "approved");
});

test("old sign-ins are cleared out when a new one starts", async () => {
  const clock = new FakeClock();
  const { logins, store } = accountServices(clock);
  await logins.start("rendr", KEY);
  clock.time += DEVICE_LOGIN_MS + 1;
  await logins.start("rendr", KEY);
  assert.equal(store.logins.size, 1);
});

test("the client's name is cleaned up before the approval page shows it", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  const start = await logins.start(`  rendr\u0000 on\n${"x".repeat(200)}‮ `, KEY);
  const view = await logins.describe(start.userCode);
  assert.equal(view?.client, `rendr on ${"x".repeat(71)}`);
  const empty = await logins.start("\u0007", KEY);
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
  const start = await logins.start("rendr on studio-mac", KEY, "203.0.113.7");
  assert.equal((await logins.describe(start.userCode))?.requestedFrom, "203.0.113.7");

  // Someone sent this link to a person on another network: clicking isn't enough.
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "198.51.100.1" }), "needs-code");
  const wrong = start.userCode === "BCDF-GHJK" ? "BCDF-GHJL" : "BCDF-GHJK";
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "198.51.100.1", typedCode: wrong }), "needs-code");
  assert.equal(await logins.approve(start.userCode, MIA), "needs-code"); // address unknown
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "198.51.100.1", typedCode: start.userCode.toLowerCase() }), "approved");

  const same = await logins.start("rendr on studio-mac", KEY, "203.0.113.7");
  assert.equal(await logins.approve(same.userCode, MIA, { approverAddress: "203.0.113.7" }), "approved");

  const unknown = await logins.start("rendr", KEY);
  assert.equal(await logins.approve(unknown.userCode, MIA, { approverAddress: "203.0.113.7" }), "needs-code");
});

test("an address can start only so many sign-ins at a time", async () => {
  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  for (let i = 0; i < SIGN_INS_PER_ADDRESS; i++) await logins.start("rendr", KEY, "203.0.113.7");
  await assert.rejects(logins.start("rendr", KEY, "203.0.113.7"), /Too many sign-ins.*Wait 10 minutes/);
  await logins.start("rendr", KEY, "198.51.100.1"); // another address is fine
  clock.time += DEVICE_LOGIN_MS + 1;
  await logins.start("rendr", KEY, "203.0.113.7");
});

test("a failure while adding the key leaves the sign-in approved, and polls at once add one key", async () => {
  const clock = new FakeClock();
  const { logins, keys, store } = accountServices(clock);
  const start = await logins.start("rendr", KEY);
  await logins.approve(start.userCode, MIA, { typedCode: start.userCode });

  const adopt = keys.adopt.bind(keys);
  keys.adopt = async () => {
    throw new Error("database is down");
  };
  await assert.rejects(logins.poll(start.deviceCode), /database is down/);
  keys.adopt = adopt;
  clock.time += POLL_SECONDS * 1000;
  assert.equal((await logins.poll(start.deviceCode)).status, "approved");

  const racing = await logins.start("rendr", commandKey().hash);
  await logins.approve(racing.userCode, MIA, { typedCode: racing.userCode });
  const results = await Promise.all([logins.poll(racing.deviceCode), logins.poll(racing.deviceCode)]);
  assert.deepEqual(results.map((result) => result.status), ["approved", "approved"]);
  // One key for each sign-in, none revoked.
  assert.equal((await keys.list(MIA.id)).length, 2);
  assert.equal(store.keys.size, 2);
});

test("a code another sign-in holds is drawn again", async () => {
  const clock = new FakeClock();
  const { logins, store } = accountServices(clock);
  const add = store.addDeviceLogin.bind(store);
  let refused = 0;
  store.addDeviceLogin = async (login, limit) => (++refused <= 2 ? "code-taken" : add(login, limit));
  const start = await logins.start("rendr", KEY);
  assert.equal(refused, 3);
  assert.equal(store.logins.size, 1);
  assert.equal([...store.logins.values()][0]?.userCode, start.userCode);

  store.addDeviceLogin = async () => "code-taken";
  await assert.rejects(logins.start("rendr", KEY), /Five new sign-in codes in a row were taken/);
});

test("sign-ins count and compare networks: an IPv4 address, or an IPv6 address's /64", async () => {
  assert.equal(networkOf("203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf(" 203.0.113.7 "), "203.0.113.7");
  assert.equal(networkOf("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), "2001:db8:1:2::/64");
  assert.equal(networkOf("2001:0db8:0001:0002::1"), "2001:db8:1:2::/64");
  assert.equal(networkOf("[2001:db8::1]"), "2001:db8:0:0::/64");
  assert.equal(networkOf("fe80::1%en0"), "fe80:0:0:0::/64");
  assert.equal(networkOf("2001:db8:1:2::203.0.113.7"), "2001:db8:1:2::/64");
  assert.equal(networkOf("::1"), "0:0:0:0::/64");
  assert.equal(networkOf("not an address"), undefined);
  assert.equal(networkOf(""), undefined);
  assert.equal(networkOf(undefined), undefined);

  const clock = new FakeClock();
  const { logins } = accountServices(clock);
  // A new IPv6 address for each sign-in doesn't get round the limit.
  for (let i = 0; i < SIGN_INS_PER_ADDRESS; i++) await logins.start("rendr", KEY, `2001:db8:1:2::${i + 1}`);
  await assert.rejects(logins.start("rendr", KEY, "2001:db8:1:2:ffff::9"), /Too many sign-ins/);
  await logins.start("rendr", KEY, "2001:db8:1:3::1"); // the next /64 is another network

  // One click approves from another address in the sign-in's /64: the same home, or the same computer's next address.
  const start = await logins.start("rendr", KEY, "2001:db8:5:6::10");
  assert.equal((await logins.describe(start.userCode))?.requestedFrom, "2001:db8:5:6::/64");
  assert.equal(await logins.approve(start.userCode, MIA, { approverAddress: "2001:db8:5:6:abcd::1" }), "approved");
});

test("sign-ins started at once from one network can't all slip under the limit", async () => {
  const { logins } = accountServices(new FakeClock());
  const results = await Promise.allSettled(Array.from({ length: SIGN_INS_PER_ADDRESS + 5 }, () => logins.start("rendr", KEY, "203.0.113.7")));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, SIGN_INS_PER_ADDRESS);
});
