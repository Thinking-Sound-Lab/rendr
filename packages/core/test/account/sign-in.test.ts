import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { CloudError, DEVICE_LOGIN_MS, RendrAccount, type RendrAccountDeps } from "@rendr/core";

import { FakeClock } from "../cloud/fakes.ts";
import { accountServices, serverFetch, SITE } from "./fakes.ts";

const root = mkdtempSync(join(tmpdir(), "rendr-sign-in-"));
after(() => rmSync(root, { recursive: true, force: true }));

const MIA = { id: "user-mia", email: "mia@example.com" };

/** A computer with its own ~/.rendr, talking to a server in memory. */
function setUp(options: { browser?: boolean } = {}) {
  const dir = mkdtempSync(join(root, "home-"));
  const clock = new FakeClock();
  const services = accountServices(clock);
  const requests: string[] = [];
  const opened: string[] = [];
  const files = { credentials: join(dir, ".rendr", "credentials.json"), login: join(dir, ".rendr", "login.json") };
  const deps: RendrAccountDeps = {
    apiUrl: SITE,
    fetch: serverFetch(services, (path) => requests.push(path)),
    clock,
    files,
    client: "rendr on studio-mac",
    openBrowser: (url) => {
      opened.push(url);
      return options.browser ?? false;
    },
  };
  return { clock, services, requests, opened, files, deps, account: new RendrAccount(deps) };
}

/** The code the person sees, as the approval page would get it. */
function shownCode(services: ReturnType<typeof accountServices>): string {
  const login = [...services.store.logins.values()].at(-1);
  assert.ok(login);
  return login.userCode;
}

function mode(file: string): number {
  return statSync(file).mode & 0o777;
}

test("without a browser, login returns the link at once; once approved, the next login signs in", async () => {
  const { services, files, account, opened } = setUp();

  const first = await account.login({ waitMs: 90_000 });
  assert.equal(first.status, "waiting");
  assert.ok(first.status === "waiting");
  assert.equal(first.browserOpened, false);
  assert.equal(opened.length, 1);
  assert.equal(first.verificationUrl, `${SITE}/device?code=${first.userCode}`);
  assert.equal(first.userCode, shownCode(services));
  assert.equal(mode(files.login), 0o600);
  assert.equal(mode(join(files.login, "..")), 0o700);

  assert.equal(await services.logins.approve(first.userCode, MIA, { typedCode: first.userCode }), "approved");
  const second = await account.login({ waitMs: 90_000 });
  assert.deepEqual(second, { status: "signed-in", email: MIA.email, apiUrl: SITE, already: false });
  assert.equal(existsSync(files.login), false);
  assert.equal(mode(files.credentials), 0o600);
  const saved = JSON.parse(readFileSync(files.credentials, "utf8"));
  assert.equal(saved.apiUrl, SITE);
  assert.match(saved.token, /^rendr_/);

  const audioRates = { unit: "USD", narrationPer600Characters: 0.1, effectPer5Seconds: 0.02, musicPer30Seconds: 0.12 };
  const empty = { email: MIA.email, balanceMicros: 0, skills: false, balance: "$0.00", audioRates, canStart: false, minimumToStart: "$10.00", topUpUrl: `${SITE}/dashboard` };
  assert.deepEqual(await account.whoami(), empty);
  const third = await account.login({ waitMs: 90_000 });
  assert.equal(third.status === "signed-in" && third.already, true);

  // The server decides whether rendr would start a GPU machine: from $10.00 up.
  const mia = services.store.accounts.get(MIA.id)!;
  mia.balanceMicros = 9_999_999;
  // A prepaid balance from before plans includes the skills.
  assert.deepEqual(await account.whoami(), { ...empty, balanceMicros: 9_999_999, balance: "$9.99", skills: true });
  mia.balanceMicros = 10_000_000;
  assert.deepEqual(await account.whoami(), { ...empty, balanceMicros: 10_000_000, balance: "$10.00", canStart: true, skills: true });
});

test("with a browser, login waits for the approval and polls at the server's pace", async () => {
  const { services, clock, requests, account } = setUp({ browser: true });
  const started = clock.now();
  let polls = 0;
  const approveOnThirdPoll = services.logins.poll.bind(services.logins);
  services.logins.poll = async (code) => {
    if (++polls === 3) await services.logins.approve(shownCode(services), MIA, { typedCode: shownCode(services) });
    return approveOnThirdPoll(code);
  };

  const progress: string[] = [];
  const result = await account.login({ waitMs: 90_000, onProgress: (message) => progress.push(message) });
  assert.deepEqual(result, { status: "signed-in", email: MIA.email, apiUrl: SITE, already: false });
  assert.equal(clock.now() - started, 2 * 5_000);
  assert.deepEqual(requests, ["/api/device", "/api/device/token", "/api/device/token", "/api/device/token"]);
  assert.match(progress[0] ?? "", /Opened the sign-in page in the browser/);
});

test("waiting stops before the agent's shell gives up, and the next login carries on with the same code", async () => {
  const { services, clock, account } = setUp({ browser: true });
  const started = clock.now();
  const first = await account.login({ waitMs: 90_000 });
  assert.equal(first.status, "waiting");
  assert.ok(clock.now() - started <= 90_000);
  const code = shownCode(services);

  const second = await account.login({ waitMs: 90_000 });
  assert.ok(second.status === "waiting");
  assert.equal(second.userCode, code);
  assert.equal(services.store.logins.size, 1);
});

test("a code from an earlier login that ran out is replaced by a new one", async () => {
  const { services, clock, account } = setUp();
  const first = await account.login({ waitMs: 90_000 });
  assert.ok(first.status === "waiting");
  clock.time += DEVICE_LOGIN_MS + 1;
  const second = await account.login({ waitMs: 90_000 });
  assert.ok(second.status === "waiting");
  assert.notEqual(second.userCode, first.userCode);
  assert.equal(second.userCode, shownCode(services));
});

test("a denied sign-in fails with what to do, and the next login starts afresh", async () => {
  const { services, files, account } = setUp();
  await account.login({ waitMs: 90_000 });
  await services.logins.deny(shownCode(services));
  await assert.rejects(account.login({ waitMs: 90_000 }), (error: Error) => {
    assert.ok(error instanceof CloudError);
    assert.equal(error.code, "sign-in");
    assert.match(error.message, /denied on the website. Run `rendr login`/);
    return true;
  });
  assert.equal(existsSync(files.login), false);
});

test("logout revokes the key on the server and forgets it here", async () => {
  const { services, files, account, deps } = setUp();
  await account.login({ waitMs: 0 });
  await services.logins.approve(shownCode(services), MIA, { typedCode: shownCode(services) });
  await account.login({ waitMs: 90_000 });
  const token: string = JSON.parse(readFileSync(files.credentials, "utf8")).token;

  assert.deepEqual(await account.logout(), { email: MIA.email, revoked: true, reachedServer: true });
  assert.equal(existsSync(files.credentials), false);
  assert.equal(await services.keys.authenticate(`Bearer ${token}`), undefined);
  assert.deepEqual(await account.logout(), { revoked: false, reachedServer: false });
  await assert.rejects(account.whoami(), /isn't signed in to rendr \(https:\/\/rendr.test\). Run `rendr login`/);

  // Signed out on the server can't be undone by the old key: whoami with it fails and forgets it.
  writeFileSync(files.credentials, JSON.stringify({ apiUrl: SITE, token, email: MIA.email }));
  await assert.rejects(new RendrAccount(deps).whoami(), /Run `rendr login`/);
  assert.equal(existsSync(files.credentials), false);
});

test("a key revoked on the website makes login sign in again", async () => {
  const { services, account } = setUp();
  await account.login({ waitMs: 0 });
  await services.logins.approve(shownCode(services), MIA, { typedCode: shownCode(services) });
  await account.login({ waitMs: 90_000 });
  const [key] = await services.keys.list(MIA.id);
  assert.ok(key);
  await services.keys.revoke(key.id, MIA.id);

  const again = await account.login({ waitMs: 90_000 });
  assert.equal(again.status, "waiting");
});

test("a sign-in belongs to its server: another address isn't signed in", async () => {
  const { services, account, deps } = setUp();
  await account.login({ waitMs: 0 });
  await services.logins.approve(shownCode(services), MIA, { typedCode: shownCode(services) });
  await account.login({ waitMs: 90_000 });
  await assert.rejects(new RendrAccount({ ...deps, apiUrl: "http://localhost:3000" }).whoami(), /isn't signed in to rendr \(http:\/\/localhost:3000\)/);
});

test("RENDR_API_KEY is used instead of a sign-in", async () => {
  const { services, deps } = setUp();
  await services.store.saveAccount(MIA.id, MIA.email);
  const { token } = await services.keys.create(MIA.id, "CI");
  const account = new RendrAccount({ ...deps, apiKey: token });
  assert.equal((await account.whoami()).email, MIA.email);
  await assert.rejects(account.login({ waitMs: 0 }), /RENDR_API_KEY is set/);
});

test("a server that can't be reached says so", async () => {
  const { deps } = setUp();
  const account = new RendrAccount({
    ...deps,
    fetch: async () => {
      throw new TypeError("fetch failed");
    },
  });
  await assert.rejects(account.login({ waitMs: 0 }), (error: Error) => {
    assert.ok(error instanceof CloudError);
    assert.equal(error.code, "unreachable");
    assert.match(error.message, /Couldn't reach rendr at https:\/\/rendr.test \(fetch failed\)/);
    return true;
  });
});

test("a poll still going at the deadline is stopped, so login never outlasts the agent's shell", async () => {
  const { services, clock, deps } = setUp({ browser: true });
  const server = serverFetch(services);
  const account = new RendrAccount({
    ...deps,
    fetch: async (input, init) => {
      if (String(input).endsWith("/api/device/token")) {
        // The server hangs; meanwhile the command's deadline comes.
        clock.time += 120_000;
        init?.signal?.throwIfAborted();
        return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
      }
      return server(input, init);
    },
  });
  const result = await account.login({ waitMs: 90_000 });
  assert.equal(result.status, "waiting");
});

test("a poll stopped at the deadline after the server approved loses nothing: the next login signs in", async () => {
  const { services, clock, deps, files } = setUp({ browser: true });
  const server = serverFetch(services);
  let hang = true;
  const account = new RendrAccount({
    ...deps,
    fetch: async (input, init) => {
      if (hang && String(input).endsWith("/api/device/token")) {
        // The person approves, the server answers "approved", and the answer is still on its way at the deadline.
        await services.logins.approve(shownCode(services), MIA, { typedCode: shownCode(services) });
        await server(input, init);
        clock.time += 120_000;
        init?.signal?.throwIfAborted();
        return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
      }
      return server(input, init);
    },
  });
  assert.equal((await account.login({ waitMs: 90_000 })).status, "waiting");
  assert.equal(existsSync(files.credentials), false);

  hang = false;
  assert.deepEqual(await account.login({ waitMs: 90_000 }), { status: "signed-in", email: MIA.email, apiUrl: SITE, already: false });
  assert.equal((await services.keys.list(MIA.id)).length, 1);
  assert.equal((await account.whoami()).email, MIA.email);
});

test("a 401 from something in front of rendr's server keeps this computer's sign-in", async () => {
  const { services, files, account, deps } = setUp();
  await account.login({ waitMs: 0 });
  await services.logins.approve(shownCode(services), MIA, { typedCode: shownCode(services) });
  await account.login({ waitMs: 90_000 });

  const guarded = new RendrAccount({
    ...deps,
    fetch: async () => new Response("<html>Authentication Required</html>", { status: 401, statusText: "Unauthorized", headers: { "content-type": "text/html" } }),
  });
  await assert.rejects(guarded.whoami(), (error: Error) => {
    assert.ok(error instanceof CloudError);
    assert.equal(error.code, "server");
    assert.match(error.message, /Something in front of rendr's server.*sign-in is kept/);
    return true;
  });
  await assert.rejects(guarded.login({ waitMs: 0 }), /Something in front of rendr's server/);
  assert.equal(existsSync(files.credentials), true);
  assert.equal((await account.whoami()).email, MIA.email);
});
