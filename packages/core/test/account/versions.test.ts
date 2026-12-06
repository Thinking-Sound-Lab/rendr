import assert from "node:assert/strict";
import { test } from "node:test";

import { checkClientVersion, CloudError, isOlderVersion, RendrAccount, RendrApi } from "@rendr/core";

import { FakeClock } from "../cloud/fakes.ts";
import { accountServices, serverFetch, SITE } from "./fakes.ts";

test("versions compare as numbers, and anything that isn't a release is never older", () => {
  assert.equal(isOlderVersion("0.1.0", "0.2.0"), true);
  assert.equal(isOlderVersion("0.9.0", "0.10.0"), true);
  assert.equal(isOlderVersion("1.0.0", "0.10.0"), false);
  assert.equal(isOlderVersion("0.2.0", "0.2.0"), false);
  assert.equal(isOlderVersion("dev", "9.9.9"), false);
  assert.equal(isOlderVersion(null, "0.1.0"), false);
  assert.equal(isOlderVersion("0.1.0", null), false);
  assert.equal(checkClientVersion("0.2.0", "0.2.0"), undefined);
  assert.equal(checkClientVersion(null, "0.2.0"), undefined);
  assert.equal(checkClientVersion("0.1.0", "0.2.0")?.status, 426);
});

test("the command hears the newest version from every answer, and a too-old one is told to update", async () => {
  const clock = new FakeClock();
  const services = accountServices(clock);
  await services.store.saveAccount("user-mia", "mia@example.com");
  const { token } = await services.keys.create("user-mia", "rendr on studio-mac");

  const heard: string[] = [];
  const account = new RendrAccount({
    apiUrl: SITE,
    apiKey: token,
    clientVersion: "0.1.0",
    onLatestVersion: (version) => heard.push(version),
    fetch: serverFetch(services, () => {}, { latest: "0.2.0" }),
  });
  assert.equal((await account.whoami()).email, "mia@example.com");
  assert.deepEqual(heard, ["0.2.0"]);

  const tooOld = new RendrAccount({ apiUrl: SITE, apiKey: token, clientVersion: "0.1.0", fetch: serverFetch(services, () => {}, { latest: "0.3.0", oldest: "0.2.0" }) });
  await assert.rejects(tooOld.whoami(), (error: Error) => {
    assert.ok(error instanceof CloudError);
    assert.equal(error.code, "outdated");
    assert.match(error.message, /This rendr \(0.1.0\) is too old.*Run `rendr update`/);
    return true;
  });

  // Asking how to update is never refused.
  const api = new RendrApi({ apiUrl: SITE, clientVersion: "0.1.0", fetch: serverFetch(services, () => {}, { latest: "0.3.0", oldest: "0.2.0" }) });
  assert.deepEqual(await api.versions(), { latest: "0.3.0", oldestSupported: "0.1.0" });
});
