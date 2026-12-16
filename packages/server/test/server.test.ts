import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { ApiKeys, CloudError, GPU_PATHS, IMAGE_VERSION, MACHINE_CREDENTIALS_PATH, partPlan, STORAGE_PROXY_ADDRESS, VERSION_HEADER } from "@rendr/core";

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
  version: "0.1.7",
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
  assert.equal(await (await server.handle(new Request("https://gpu.test/health"))).text(), "ok 0.1.7", "and which release it is");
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

test("getting ready to start a machine needs $10; uploading needs more than $0; records and removing never need anything", async () => {
  const { call, person, store } = world();
  const mia = await person(MIA, 9_990_000);
  const refused = await call(mia, GPU_PATHS.prepare);
  assert.equal(refused.status, 402);
  assert.equal(refused.body.code, "balance");
  assert.match(refused.body.error, /\$9\.99.*\$10\.00.*https:\/\/rendr\.test\/dashboard/);
  store.accounts.get(MIA)!.balanceMicros = 10 * DOLLARS;
  assert.deepEqual((await call(mia, GPU_PATHS.prepare)).body, { address: STORAGE_PROXY_ADDRESS });

  await call(mia, GPU_PATHS.write, { key: "projects/p-1/a", text: "x" });
  store.accounts.get(MIA)!.balanceMicros = -200_000;
  // At $0 or below a customer can still stop and cancel what they started, which writes records.
  assert.equal((await call(mia, GPU_PATHS.write, { key: "projects/p-1/runs/r-1/cancel", text: "x" })).status, 200);
  assert.equal((await call(mia, GPU_PATHS.writeIf, { key: "projects/p-1/project.json", text: "{}" })).body.written, true);
  const upload = await call(mia, GPU_PATHS.uploadWhole, { key: "projects/p-1/c", size: 10 });
  assert.deepEqual([upload.status, upload.body.code], [402, "balance"]);
  assert.equal((await call(mia, GPU_PATHS.uploadStart, { key: "projects/p-1/d", size: 10 ** 9 })).body.code, "balance");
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

test("whole-file upload addresses count until they're used or run out, so they can't be collected past the quota", async () => {
  const MiB = 1024 * 1024;
  const { call, person, store, clock, cloud } = world({ storageQuotaBytes: 40 * MiB });
  const mia = await person(MIA, 20 * DOLLARS);
  const ask = (name: string) => call(mia, GPU_PATHS.uploadWhole, { key: `projects/p-1/${name}`, size: 16 * MiB });

  assert.equal((await ask("a")).status, 200);
  assert.equal((await ask("b")).status, 200);
  const third = await ask("c");
  assert.deepEqual([third.status, third.body.code], [429, "storage-quota"], "the recount before refusing still counts the unused addresses");
  const big = await call(mia, GPU_PATHS.uploadWhole, { key: "projects/p-1/big", size: 16 * MiB + 1 });
  assert.deepEqual([big.status, big.body.code], [400, "invalid"], "a file over one part goes in parts");

  // One address is used: the file counts once, not as a file and an address.
  cloud.storage.objects.set(`projects/${MIA}/p-1/a`, { body: Buffer.alloc(16 * MiB), etag: '"a"', modified: new Date(clock.now()) });
  await store.setStoredBytes(MIA, 10 ** 12);
  assert.equal((await ask("c")).status, 429, "a: 16 MiB stored, b: 16 MiB not used yet, c: 16 MiB more is over 40");

  // Once the addresses have run out, the one never used counts for nothing, and its record goes.
  clock.time += 61 * 60_000;
  await store.setStoredBytes(MIA, 10 ** 12);
  assert.equal((await ask("c")).status, 200);
  assert.equal((await store.uploadsSince(MIA, 0)).filter((one) => one.uploadId.startsWith("put:")).length, 1, "only c's address is left");
});

test("a request with malformed parts is refused as invalid, not as a server failure", async () => {
  const { call, person } = world();
  const mia = await person(MIA, 20 * DOLLARS);
  for (const parts of [[null], [7], [[]], "parts"]) {
    const answer = await call(mia, GPU_PATHS.uploadComplete, { key: "projects/p-1/x", size: 20 * 1024 * 1024, uploadId: "up-1", parts });
    assert.deepEqual([answer.status, answer.body.code], [400, "invalid"], JSON.stringify(parts));
  }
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

test("an upload in parts counts its whole size when it starts, and its parts are signed only for that size", async () => {
  const MiB = 1024 * 1024;
  const { call, person, store, cloud } = world({ storageQuotaBytes: 100 * MiB });
  const mia = await person(MIA, 20 * DOLLARS);
  const leo = await person(LEO, 20 * DOLLARS);
  const key = "projects/p-1/fluid.vdb";
  const sha256 = Buffer.alloc(32, 1).toString("base64");

  const small = (await call(mia, GPU_PATHS.uploadStart, { key, size: 1 })).body.uploadId;
  const huge = 5 * 1024 ** 4;
  const lie = await call(mia, GPU_PATHS.uploadPart, { key, size: huge, uploadId: small, number: 1, partSize: partPlan(huge).partBytes, sha256 });
  assert.deepEqual([lie.status, lie.body.code], [400, "invalid"], "a part can't be signed for a bigger file than the upload started for");
  assert.equal((await call(mia, GPU_PATHS.uploadComplete, { key, size: 0, uploadId: small, parts: [] })).body.code, "invalid");

  const big = (await call(mia, GPU_PATHS.uploadStart, { key, size: 60 * MiB })).body.uploadId;
  assert.equal(store.stored.get(MIA), 60 * MiB + 1, "counted when it starts, before any part is sent");
  const again = await call(mia, GPU_PATHS.uploadStart, { key: "projects/p-1/other.vdb", size: 60 * MiB });
  assert.deepEqual([again.status, again.body.code], [429, "storage-quota"], "uploads under way count, even after a recount");

  const theirs = await call(leo, GPU_PATHS.uploadPart, { key, size: 60 * MiB, uploadId: big, number: 1, partSize: 16 * MiB, sha256 });
  assert.deepEqual([theirs.status, theirs.body.code], [404, "not-found"]);
  const unfinished = (await call(mia, GPU_PATHS.uploadUnfinished, { key })).body.uploads;
  assert.deepEqual(unfinished.map((one: { uploadId: string; size: number }) => [one.uploadId, one.size]).sort(), [[big, 60 * MiB], [small, 1]].sort());
  cloud.storage.uploads.set("up-not-ours", { key: `projects/${MIA}/p-1/fluid.vdb`, initiated: 0, parts: new Map() });
  assert.equal((await call(mia, GPU_PATHS.uploadUnfinished, { key })).body.uploads.length, 2, "only uploads the server started are resumed");
});

test("a download is counted from where it carries on, and its address fetches only that, for a couple of minutes", async () => {
  const { call, person, store, cloud, clock } = world();
  const mia = await person(MIA, 20 * DOLLARS);
  await cloud.storage.write(`projects/${MIA}/p-1/out/frame.png`, "x".repeat(1000));
  const { request } = (await call(mia, GPU_PATHS.download, { key: "projects/p-1/out/frame.png", offset: 990 })).body;
  assert.deepEqual(store.downloads.get(MIA)?.bytes, 10);
  assert.equal(request.headers.range, "bytes=990-");
  assert.equal((await cloud.storage.s3Fetch(request.url)).status, 403, "the whole file, though 10 bytes were counted");
  const rest = await cloud.storage.s3Fetch(request.url, { headers: { range: "bytes=990-" } });
  assert.deepEqual([rest.status, (await rest.arrayBuffer()).byteLength], [206, 10]);
  clock.time += 3 * 60_000;
  assert.equal((await cloud.storage.s3Fetch(request.url, { headers: { range: "bytes=990-" } })).status, 403, "and not for long");
});

test("one key may make a burst of requests, is then told it's busy, and gets room back as time goes by", async () => {
  const { call, person, clock } = world();
  const mia = await person(MIA, 20 * DOLLARS);
  const list = () => call(mia, GPU_PATHS.list, { prefix: "projects/" });
  for (let at = 0; at < 300; at++) assert.equal((await list()).status, 200);
  const busy = await list();
  assert.deepEqual([busy.status, busy.body.code], [429, "busy"]);
  clock.time += 1000;
  for (let at = 0; at < 100; at++) assert.equal((await list()).status, 200);
  assert.equal((await list()).body.code, "busy");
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
  const swapped = await call(mia, GPU_PATHS.launch, { ...request, machineType: "g7e.2xlarge" });
  assert.equal(swapped.body.code, "invalid");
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
  const { call, person, store } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  assert.equal((await call(mia, GPU_PATHS.launch, job({ machineType: "p5.48xlarge" }))).body.code, "invalid");
  assert.equal((await call(mia, GPU_PATHS.launch, job({ subnetId: "subnet-elsewhere" }))).body.code, "invalid");
  assert.equal((await call(mia, GPU_PATHS.launch, job({ startupScript: undefined }))).body.code, "invalid");
  assert.equal((await call(mia, GPU_PATHS.launch, job({ launchId: "again" }))).body.code, "invalid");
  const noNewline = await call(mia, GPU_PATHS.launch, job({ startupScript: "#!/bin/bash" }));
  assert.deepEqual([noNewline.status, noNewline.body.code], [400, "invalid"], "a #! line with nothing after it is the client's mistake");
  assert.equal(store.machines.size, 0, "and nothing was reserved for it");
});

test("a start makes sure machines can reach storage, and is refused before anything is reserved if they can't", async () => {
  const { call, person, cloud, store, clock } = world({ maxVcpusPerCustomer: 16 });
  const mia = await person(MIA, 50 * DOLLARS);
  cloud.routeError = new Error("RequestLimitExceeded");
  assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 500);
  assert.deepEqual([cloud.launches.length, store.machines.size], [0, 0]);
  cloud.routeError = undefined;
  assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 200);
  assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 200);
  assert.deepEqual(cloud.routesChecked, ["vpc-1"], "checked once for a few minutes");
  clock.time += 6 * 60_000;
  assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 200);
  assert.deepEqual(cloud.routesChecked, ["vpc-1", "vpc-1"], "and again after");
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

test("a machine started a moment ago can be deleted before EC2 lists it, but only by its customer", async () => {
  const { call, person, cloud } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  const leo = await person(LEO, 50 * DOLLARS);
  const { id } = (await call(mia, GPU_PATHS.launch, job())).body;
  cloud.unlisted.add(id);
  assert.deepEqual((await call(leo, GPU_PATHS.terminate, { kind: "job", id })).body.code, "not-found");
  assert.deepEqual((await call(mia, GPU_PATHS.terminate, { kind: "gpu", id })).body.code, "not-found", "it's a job machine");
  assert.equal(cloud.machines[0]!.state, "pending");
  assert.equal((await call(mia, GPU_PATHS.terminate, { kind: "job", id })).status, 200);
  assert.equal(cloud.machines[0]!.state, "terminated");
});

test("a start refused for its script's size reserves nothing", async () => {
  const { call, person, store } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  const big = await call(mia, GPU_PATHS.launch, job({ startupScript: `#!/bin/bash\n${"x".repeat(16 * 1024)}` }));
  assert.deepEqual([big.status, big.body.code], [400, "invalid"]);
  assert.deepEqual(await store.openMachines(), [], "so it doesn't hold the customer's room under the cap");
});

test("machines start only from an image made for what they rely on", async () => {
  const { call, person, cloud } = world();
  const mia = await person(MIA, 50 * DOLLARS);
  cloud.imageList = [{ id: "ami-old", name: "rendr-gpu-old", state: "ready", version: IMAGE_VERSION - 1 }];
  const refused = await call(mia, GPU_PATHS.launch, job());
  assert.deepEqual([refused.status, refused.body.code], [503, "not-set-up"]);
  assert.deepEqual(cloud.launches, []);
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

test("one machine whose metering fails doesn't stop the others from being charged or switched off", async () => {
  const { server, clock, cloud, store, person, balance } = world();
  await person(MIA, 50 * DOLLARS);
  await person(LEO, 50 * DOLLARS);
  const mia = await server.machines.launch(MIA, { ...job(), kind: "job" } as never);
  await server.machines.launch(LEO, { ...job(), kind: "job" } as never);
  // A customer deleted while their machine ran: no account, and a lost row, so the meter finds it with no record.
  const GONE = "11111111-2222-4333-8444-555555555555";
  cloud.machines.push({ id: "i-orphan", type: "g6.xlarge", state: "running", launchedAt: clock.now(), userId: GONE, role: "gpu-job", jobId: "p-9", launchId: randomUUID() });
  const charge = store.chargeMachine.bind(store);
  const miaLaunch = [...store.machines.values()].find((one) => one.instanceId === mia.id)!.launchId;
  store.chargeMachine = async (launchId, until) => {
    if (launchId === miaLaunch) throw new Error("Couldn't charge a machine in Supabase: timeout");
    return charge(launchId, until);
  };
  clock.time += 10 * 60_000;
  const report = await server.meter.once();
  assert.equal(report.failed, 1);
  assert.equal(balance(LEO), 50 * DOLLARS - Math.round((10 * G6_PER_HOUR) / 60), "Leo's machine was charged all the same");
  assert.equal(balance(MIA), 50 * DOLLARS, "Mia's is charged next time, for the whole time");
  assert.equal(cloud.machines.find((one) => one.id === "i-orphan")!.state, "terminated", "nobody pays for the orphan, so it's off");
});

test("two server tasks finding the same machine with no record at once: one adopts it, and neither switches it off", async () => {
  const { server, clock, cloud, store, person, balance } = world();
  const other = createGpuServer({ store, cloud, clock, settings: SETTINGS, log: () => {} });
  await person(MIA, 50 * DOLLARS);
  cloud.machines.push({ id: "i-lost", type: "g6.xlarge", state: "running", launchedAt: clock.now(), userId: MIA, role: "gpu-job", jobId: "p-1", launchId: randomUUID() });
  clock.time += 10 * 60_000;
  const [a, b] = await Promise.all([server.meter.once(), other.meter.once()]);
  assert.equal(a.adopted + b.adopted, 1);
  assert.equal(a.switchedOff + b.switchedOff, 0);
  assert.equal(cloud.machines[0]!.state, "running");
  await server.meter.once();
  assert.equal(balance(MIA), 50 * DOLLARS - Math.round((10 * G6_PER_HOUR) / 60), "charged once, from its launch");
});

test("a machine with no record whose type isn't in the catalog is switched off, not run for free", async () => {
  const { server, clock, cloud, store, person } = world();
  await person(MIA, 50 * DOLLARS);
  cloud.machines.push({ id: "i-old", type: "g5.48xlarge", state: "running", launchedAt: clock.now(), userId: MIA, role: "gpu", launchId: randomUUID() });
  clock.time += 10 * 60_000;
  const report = await server.meter.once();
  assert.deepEqual([report.adopted, report.switchedOff], [0, 1]);
  assert.equal(cloud.machines[0]!.state, "terminated");
  assert.equal(store.machines.size, 0);
});

test("only machines using the depleted balance lose storage access and shut down", async () => {
  for (const exhausted of ["prepaid", "monthly"]) {
    const { server, clock, cloud, store, person, call, send } = world();
    const mia = await person(MIA, 50 * DOLLARS);
    const first = job();
    const second = job({ jobId: "second" });
    assert.equal((await call(mia, GPU_PATHS.launch, first)).status, 200);
    const account = store.accounts.get(MIA)!;
    account.subscription = {
      plan: "pro", credits: 1200, until: clock.now() + 86400000, cancelling: false,
      status: "active", subscriptionId: "sub", customerId: "customer",
    };
    assert.equal((await call(mia, GPU_PATHS.launch, second)).status, 200);
    const outOfDollars = exhausted === "prepaid";
    if (outOfDollars) account.balanceMicros = 0;
    else account.subscription.credits = 0;
    const credentials = (launch: string) =>
      send(MACHINE_CREDENTIALS_PATH, {}, { authorization: `Bearer ${machineToken(SECRET, launch)}` });
    assert.equal((await credentials(first.launchId)).status, outOfDollars ? 403 : 200);
    assert.equal((await credentials(second.launchId)).status, outOfDollars ? 200 : 403);
    clock.time += 60_000;
    const report = await server.meter.once();
    assert.equal(report.switchedOff, 1);
    assert.equal(report.failed, 0);
    assert.equal(cloud.machines[0]!.state === "terminated", outOfDollars);
    assert.equal(cloud.machines[1]!.state === "terminated", !outOfDollars);
  }
});

test("prepaid quota messages use the smaller of the account cap and server limit", async () => {
  for (const maxVcpusPerCustomer of [8, 32]) {
    const { person, call } = world({ maxVcpusPerCustomer });
    const mia = await person(MIA, 50 * DOLLARS);
    const cap = Math.min(16, maxVcpusPerCustomer);
    for (let n = 0; n < cap / 4; n++) assert.equal((await call(mia, GPU_PATHS.launch, job())).status, 200);
    const refused = await call(mia, GPU_PATHS.launch, job());
    assert.equal(refused.body.code, "quota");
    assert.match(refused.body.error, new RegExp(`up to ${cap} vCPUs`));
  }
});
