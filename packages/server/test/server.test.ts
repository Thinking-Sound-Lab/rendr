import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { ApiKeys, CloudError, GPU_PATHS, MACHINE_CREDENTIALS_PATH, STORAGE_PROXY_ADDRESS, VERSION_HEADER } from "@rendr/core";

import { MemoryAccountStore } from "../../core/test/account/fakes.ts";
import { FakeClock } from "../../core/test/cloud/fakes.ts";
import { machineToken } from "../src/machine-tokens.ts";
import { createGpuServer, type GpuServerSettings } from "../src/server.ts";
import { FakeCloud } from "./fakes.ts";

const SECRET = "test-secret-0123456789abcdef0123456789";
const SETTINGS: GpuServerSettings = {
  publicUrl: "https://gpu.test",
  siteUrl: "https://rendr.test",
  machineTokenSecret: SECRET,
  maxVcpusPerCustomer: 8,
  maxRunHours: 6,
  idleStopMinutes: 15,
  storageQuotaBytes: 10_000,
  downloadBytesPerDay: 100_000,
  bucket: "rendr-data-1-us-east-1",
  region: "us-east-1",
};
const MIA = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const LEO = "0a1b2c3d-4e5f-4061-8728-394a5b6c7d8e";
const DOLLARS = 1_000_000;
/** A g6.xlarge: 4 vCPUs, $1.39 an hour. */
const G6_PER_HOUR = 1_390_000;

function world(settings: Partial<GpuServerSettings> = {}) {
  const clock = new FakeClock();
  const store = new MemoryAccountStore();
  const cloud = new FakeCloud(clock);
  const server = createGpuServer({ store, cloud, clock, settings: { ...SETTINGS, ...settings }, log: () => {} });
  const keys = new ApiKeys({ store, clock });
  /** A customer with this balance, and their rendr key. */
  const person = async (uid: string, balanceMicros: number) => {
    store.accounts.set(uid, { userId: uid, email: `${uid.slice(0, 4)}@example.com`, balanceMicros });
    return (await keys.create(uid, "rendr on test")).token;
  };
  const send = async (path: string, body: unknown, headers: Record<string, string>) => {
    const response = await server.handle(
      new Request(`https://gpu.test${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, any> };
  };
  const call = (token: string, path: string, body: unknown = {}) => send(path, body, { authorization: `Bearer ${token}` });
  const balance = (uid: string) => store.accounts.get(uid)!.balanceMicros;
  return { clock, store, cloud, server, person, send, call, balance };
}

function job(overrides: Record<string, unknown> = {}) {
  return { kind: "job", launchId: randomUUID(), machineType: "g6.xlarge", subnetId: "subnet-a", jobId: "p-1", startupScript: "#!/bin/bash\necho rendering\n", ...overrides };
}

test("health answers without a key; everything else needs one, from a command that isn't too old", async () => {
  const { server, send, person } = world();
  assert.equal(await (await server.handle(new Request("https://gpu.test/health"))).text(), "ok");
  const anonymous = await send(GPU_PATHS.list, { prefix: "projects/" }, {});
  assert.deepEqual([anonymous.status, anonymous.body.code], [401, "sign-in"]);
  const token = await person(MIA, 0);
  const old = await send(GPU_PATHS.list, { prefix: "projects/" }, { authorization: `Bearer ${token}`, [VERSION_HEADER]: "0.0.1" });
  assert.deepEqual([old.status, old.body.code], [426, "outdated"]);
});

test("each customer's files are in their own folder, out of every other customer's reach", async () => {
  const { call, person, cloud } = world();
  const mia = await person(MIA, 20 * DOLLARS);
  const leo = await person(LEO, 20 * DOLLARS);
  assert.equal((await call(mia, GPU_PATHS.write, { key: "projects/p-1/notes", text: "hello" })).status, 200);
  assert.ok(cloud.storage.objects.has(`projects/${MIA}/p-1/notes`));
  assert.deepEqual((await call(mia, GPU_PATHS.read, { key: "projects/p-1/notes" })).body.text, "hello");
  assert.deepEqual((await call(leo, GPU_PATHS.read, { key: "projects/p-1/notes" })).body, { found: false });
  assert.deepEqual((await call(leo, GPU_PATHS.read, { key: `projects/${MIA}/p-1/notes` })).body, { found: false }, "naming her folder stays inside his");
  assert.deepEqual(
    (await call(mia, GPU_PATHS.list, { prefix: "projects/p-1/" })).body.files.map((file: { key: string }) => file.key),
    ["projects/p-1/notes"],
  );
  assert.deepEqual((await call(leo, GPU_PATHS.list, { prefix: "projects/" })).body.files, []);
  const outside = await call(mia, GPU_PATHS.read, { key: "../secrets" });
  assert.deepEqual([outside.status, outside.body.code], [400, "invalid"]);
});

test("conditional writes keep their meaning: one of two writers wins", async () => {
  const { call, person } = world();
  const mia = await person(MIA, 20 * DOLLARS);
  assert.equal((await call(mia, GPU_PATHS.writeIf, { key: "projects/p-1/project.json", text: "a" })).body.written, true);
  assert.equal((await call(mia, GPU_PATHS.writeIf, { key: "projects/p-1/project.json", text: "b" })).body.written, false);
  const { version } = (await call(mia, GPU_PATHS.read, { key: "projects/p-1/project.json" })).body;
  assert.equal((await call(mia, GPU_PATHS.writeIf, { key: "projects/p-1/project.json", text: "c", version })).body.written, true);
  assert.equal((await call(mia, GPU_PATHS.writeIf, { key: "projects/p-1/project.json", text: "d", version })).body.written, false);
});

test("getting ready to start a machine needs $10; storing more needs more than $0; removing never needs anything", async () => {
  const { call, person, store } = world();
  const mia = await person(MIA, 9_990_000);
  const refused = await call(mia, GPU_PATHS.prepare);
  assert.equal(refused.status, 402);
  assert.equal(refused.body.code, "balance");
  assert.match(refused.body.error, /\$9\.99.*\$10\.00.*https:\/\/rendr\.test\/dashboard/);
  store.accounts.get(MIA)!.balanceMicros = 10 * DOLLARS;
  assert.deepEqual((await call(mia, GPU_PATHS.prepare)).body, { address: STORAGE_PROXY_ADDRESS });

  await call(mia, GPU_PATHS.write, { key: "projects/p-1/a", text: "x" });
  store.accounts.get(MIA)!.balanceMicros = 0;
  const write = await call(mia, GPU_PATHS.write, { key: "projects/p-1/b", text: "x" });
  assert.deepEqual([write.status, write.body.code], [402, "balance"]);
  assert.equal((await call(mia, GPU_PATHS.uploadWhole, { key: "projects/p-1/c", size: 10 })).body.code, "balance");
  assert.equal((await call(mia, GPU_PATHS.remove, { keys: ["projects/p-1/a"] })).status, 200);
});

test("storage stops at the customer's quota, counted again before refusing", async () => {
  const { call, person, store } = world({ storageQuotaBytes: 1000 });
  const mia = await person(MIA, 20 * DOLLARS);
  assert.equal((await call(mia, GPU_PATHS.write, { key: "projects/p-1/a", text: "x".repeat(600) })).status, 200);
  const over = await call(mia, GPU_PATHS.uploadWhole, { key: "projects/p-1/b", size: 600 });
  assert.deepEqual([over.status, over.body.code], [429, "storage-quota"]);
  // The count drifted high (files deleted by lifecycle rules): a fresh count lets it through.
  await store.setStoredBytes(MIA, 5000);
  assert.equal((await call(mia, GPU_PATHS.uploadWhole, { key: "projects/p-1/c", size: 300 })).status, 200);
});

test("presigned uploads are signed for their exact size, and parts for their checksum, sent as a header", async () => {
  const { call, person } = world({ storageQuotaBytes: 10 ** 12 });
  const mia = await person(MIA, 20 * DOLLARS);
  const whole = (await call(mia, GPU_PATHS.uploadWhole, { key: "projects/p-1/scene.blend", size: 1234 })).body;
  assert.equal(whole.headers["content-length"], "1234");
  const size = 40 * 1024 * 1024;
  const { uploadId } = (await call(mia, GPU_PATHS.uploadStart, { key: "projects/p-1/big.vdb", size })).body;
  const sha256 = Buffer.alloc(32, 1).toString("base64");
  const part = (await call(mia, GPU_PATHS.uploadPart, { key: "projects/p-1/big.vdb", size, uploadId, number: 3, partSize: size - 32 * 1024 * 1024, sha256 })).body;
  assert.equal(part.headers["x-amz-checksum-sha256"], sha256);
  assert.equal(part.headers["content-length"], String(8 * 1024 * 1024));
  const wrong = await call(mia, GPU_PATHS.uploadPart, { key: "projects/p-1/big.vdb", size, uploadId, number: 3, partSize: 16 * 1024 * 1024, sha256 });
  assert.equal(wrong.body.code, "invalid", "a part of another size than the file's split gives");
});

test("a start needs $10 and room under the vCPU cap, and its machine gets the storage preamble, tags and alarm", async () => {
  const { call, person, cloud, store } = world();
  const mia = await person(MIA, 9 * DOLLARS);
  assert.equal((await call(mia, GPU_PATHS.launch, job())).body.code, "balance");
  assert.equal(cloud.launches.length, 0, "nothing was started");
  store.accounts.get(MIA)!.balanceMicros = 50 * DOLLARS;

  const request = job();
  const { id } = (await call(mia, GPU_PATHS.launch, request)).body;
  const [spec] = cloud.launches;
  assert.equal(spec!.owner, MIA);
  assert.equal(spec!.imageId, "ami-rendr");
  assert.equal(spec!.firewallId, "sg-rendr");
  assert.match(spec!.startupScript, /^#!\/bin\/bash\n# rendr: this machine's storage/);
  assert.ok(spec!.startupScript.includes(machineToken(SECRET, request.launchId)));
  assert.ok(spec!.startupScript.endsWith("echo rendering\n"));
  assert.deepEqual(cloud.alarm.ensured, [[id, 30, "remove"]]);
  assert.equal(store.machines.get(request.launchId)!.instanceId, id);

  assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 200, "8 vCPUs: a second g6 fits");
  const capped = await call(mia, GPU_PATHS.launch, job());
  assert.deepEqual([capped.status, capped.body.code], [429, "quota"]);
});

test("a retried start gets the machine the first one started, never a second", async () => {
  const { call, person, cloud } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  const request = job();
  const first = (await call(mia, GPU_PATHS.launch, request)).body.id;
  const again = (await call(mia, GPU_PATHS.launch, request)).body.id;
  assert.equal(again, first);
  assert.equal(cloud.machines.length, 1);
  const leo = await person(LEO, 50 * DOLLARS);
  assert.equal((await call(leo, GPU_PATHS.launch, request)).body.code, "invalid", "someone else's launch id");
});

test("a start the cloud turns down, or whose alarm can't be made, leaves nothing running or reserved", async () => {
  const { call, person, cloud, store } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  cloud.launchError = new CloudError("no-capacity", "AWS has no free GPU machines of this type in this zone right now.");
  const busy = await call(mia, GPU_PATHS.launch, job());
  assert.deepEqual([busy.status, busy.body.code], [503, "no-capacity"]);
  cloud.launchError = new CloudError("quota", "Your AWS quota for GPU machines is used up.");
  assert.match((await call(mia, GPU_PATHS.launch, job())).body.error, /rendr's GPU machines of this type are all in use/);
  cloud.launchError = undefined;
  cloud.alarm.fail = true;
  assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 500);
  assert.equal(cloud.machines[0]!.state, "terminated");
  assert.deepEqual((await store.openMachines()).length, 0);
});

test("starts are checked whatever the client sends", async () => {
  const { call, person } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  assert.equal((await call(mia, GPU_PATHS.launch, job({ machineType: "p5.48xlarge" }))).body.code, "invalid");
  assert.equal((await call(mia, GPU_PATHS.launch, job({ subnetId: "subnet-elsewhere" }))).body.code, "invalid");
  assert.equal((await call(mia, GPU_PATHS.launch, job({ startupScript: undefined }))).body.code, "invalid");
  assert.equal((await call(mia, GPU_PATHS.launch, job({ launchId: "again" }))).body.code, "invalid");
});

test("a customer lists and deletes only their own machines", async () => {
  const { call, person, cloud } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  const leo = await person(LEO, 50 * DOLLARS);
  const { id } = (await call(mia, GPU_PATHS.launch, job())).body;
  assert.deepEqual((await call(mia, GPU_PATHS.machines, { kind: "job", jobId: "p-1" })).body.machines.map((one: { id: string }) => one.id), [id]);
  assert.deepEqual((await call(leo, GPU_PATHS.machines, { kind: "job" })).body.machines, []);
  const theirs = await call(leo, GPU_PATHS.terminate, { kind: "job", id });
  assert.deepEqual([theirs.status, theirs.body.code], [404, "not-found"]);
  assert.equal(cloud.machines[0]!.state, "pending");
  assert.equal((await call(mia, GPU_PATHS.terminate, { kind: "job", id })).status, 200);
  assert.equal(cloud.machines[0]!.state, "terminated");
});

test("the meter charges by the second, once however often or at once it runs", async () => {
  const { call, person, server, clock, balance } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  await call(mia, GPU_PATHS.launch, job());
  clock.time += 30 * 60_000;
  await Promise.all([server.meter.once(), server.meter.once()]);
  await server.meter.once();
  assert.equal(balance(MIA), 50 * DOLLARS - G6_PER_HOUR / 2);
});

test("a machine that's gone is charged up to when it went; one missing a moment isn't ended", async () => {
  const { call, person, server, clock, cloud, store, balance } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  const request = job();
  const { id } = (await call(mia, GPU_PATHS.launch, request)).body;
  clock.time += 10 * 60_000;
  await server.meter.once();
  // EC2's listing drops it for a moment: nothing ends, and nothing is charged meanwhile...
  const saved = cloud.machines.splice(0);
  clock.time += 60_000;
  await server.meter.once();
  assert.equal(store.machines.get(request.launchId)!.endedAt, undefined);
  // ...then it shows again, and the gap is charged with the rest.
  cloud.machines.push(...saved);
  clock.time += 60_000;
  await server.meter.once();
  assert.equal(balance(MIA), 50 * DOLLARS - Math.round((12 * G6_PER_HOUR) / 60));
  // It switches itself off; two minutes later the meter sees it terminated.
  clock.time += 60_000;
  await cloud.terminate(id);
  clock.time += 2 * 60_000;
  await server.meter.once();
  assert.equal(store.machines.get(request.launchId)!.endedReason, "gone");
  assert.equal(balance(MIA), 50 * DOLLARS - Math.round((13 * G6_PER_HOUR) / 60), "up to when it went, not when the meter noticed");
});

test("after an outage, a machine that vanished is charged only up to a minute after it was last seen", async () => {
  const { call, person, server, clock, cloud, balance } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  await call(mia, GPU_PATHS.launch, job());
  clock.time += 5 * 60_000;
  await server.meter.once();
  cloud.machines.length = 0; // Gone from EC2's listing altogether while the server was down.
  clock.time += 3 * 3_600_000;
  await server.meter.once();
  assert.equal(balance(MIA), 50 * DOLLARS - Math.round((6 * G6_PER_HOUR) / 60));
});

test("machines are switched off when their customer's balance runs out, or past rendr's max hours", async () => {
  const broke = world();
  const mia = await broke.person(MIA, 10 * DOLLARS);
  await broke.call(mia, GPU_PATHS.launch, job());
  await broke.call(mia, GPU_PATHS.launch, job({ jobId: "p-2" }));
  broke.clock.time += 4 * 3_600_000; // 2 machines x 4 h x $1.39 is more than $10.
  await broke.server.meter.once();
  assert.deepEqual(broke.cloud.machines.map((one) => one.state), ["terminated", "terminated"]);
  assert.deepEqual([...broke.store.machines.values()].map((one) => one.endedReason), ["balance", "balance"]);

  const long = world();
  const leo = await long.person(LEO, 500 * DOLLARS);
  await long.call(leo, GPU_PATHS.launch, job());
  long.clock.time += 6 * 3_600_000 + 16 * 60_000;
  await long.server.meter.once();
  assert.equal(long.cloud.machines[0]!.state, "terminated");
  assert.equal([...long.store.machines.values()][0]!.endedReason, "max-hours");
});

test("the meter adopts a machine rendr has no record of, but not a start still being recorded", async () => {
  const { server, clock, cloud, store, person, balance } = world();
  await person(MIA, 50 * DOLLARS);
  const launchId = randomUUID();
  cloud.machines.push({ id: "i-lost", type: "g6.xlarge", state: "running", launchedAt: clock.now(), userId: MIA, role: "gpu-job", jobId: "p-1", launchId });
  clock.time += 60_000;
  await server.meter.once();
  assert.equal(store.machines.size, 0, "a minute old: its start may still be recording it");
  clock.time += 9 * 60_000;
  assert.equal((await server.meter.once()).adopted, 1);
  assert.equal(store.machines.get(launchId)!.instanceId, "i-lost");
  assert.equal(balance(MIA), 50 * DOLLARS - Math.round((10 * G6_PER_HOUR) / 60), "charged from its launch");
});

test("a reservation whose start never got a machine is let go; one EC2 started is linked", async () => {
  const { server, clock, cloud, store, person } = world();
  await person(MIA, 50 * DOLLARS);
  const reserve = (launchId: string) =>
    store.reserveMachine(
      { launchId, userId: MIA, kind: "job", jobId: "p-1", machineType: "g6.xlarge", vcpus: 4, microsPerHour: G6_PER_HOUR, reservedAt: clock.now() },
      { minBalanceMicros: 0, maxVcpus: 100 },
    );
  const lost = randomUUID();
  const started = randomUUID();
  await reserve(lost);
  await reserve(started);
  cloud.machines.push({ id: "i-9", type: "g6.xlarge", state: "running", launchedAt: clock.now(), userId: MIA, role: "gpu-job", launchId: started });
  clock.time += 11 * 60_000;
  await server.meter.once();
  assert.equal(store.machines.get(lost)!.endedReason, "launch-failed");
  assert.equal(store.machines.get(started)!.instanceId, "i-9");
  assert.equal(store.machines.get(started)!.endedAt, undefined);
});

test("a machine gets storage credentials for its own customer while it's on and they can pay", async () => {
  const { call, send, person, server, cloud, store, clock } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  const request = job();
  await call(mia, GPU_PATHS.launch, request);
  const token = machineToken(SECRET, request.launchId);
  const ask = () => send(MACHINE_CREDENTIALS_PATH, {}, { authorization: `Bearer ${token}` });
  const first = await ask();
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.uid, first.body.bucket, first.body.accessKeyId], [MIA, "rendr-data-1-us-east-1", "ASIA1"]);
  await ask();
  assert.equal(cloud.credentialsMade.length, 1, "kept and handed out again");
  assert.deepEqual(cloud.credentialsMade[0], { uid: MIA, sessionName: "rendr-i-1" });

  assert.equal((await send(MACHINE_CREDENTIALS_PATH, {}, { authorization: `Bearer ${machineToken("another-secret-0123456789abcdef", request.launchId)}` })).status, 403);
  store.accounts.get(MIA)!.balanceMicros = 0;
  assert.equal((await ask()).status, 403, "nothing left to pay with");
  store.accounts.get(MIA)!.balanceMicros = 50 * DOLLARS;
  clock.time += 7 * 3_600_000;
  assert.equal((await ask()).status, 403, "past max hours");
  void server;
});
