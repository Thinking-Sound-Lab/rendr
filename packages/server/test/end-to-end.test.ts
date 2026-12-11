import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { ApiKeys, CloudError, createGpu, DEFAULT_CONFIG, GpuApi, RendrStorage, STORAGE_PROXY_ADDRESS } from "@rendr/core";

import { MemoryAccountStore } from "../../core/test/account/fakes.ts";
import { FakeClock } from "../../core/test/cloud/fakes.ts";
import { createGpuServer, type GpuServerSettings } from "../src/server.ts";
import { FakeCloud } from "./fakes.ts";

/*
 * The rendr command's own services (createGpu: projects, the GPU service, storage), through the GPU server's real
 * routes, to rendr's AWS account in memory. File bodies go through the server's presigned requests to a stand-in S3.
 */

const MIA = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const SETTINGS: GpuServerSettings = {
  publicUrl: "https://gpu.test",
  siteUrl: "https://rendr.test",
  machineTokenSecret: "test-secret-0123456789abcdef0123456789",
  maxVcpusPerCustomer: 16,
  maxRunHours: 6,
  idleStopMinutes: 15,
  storageQuotaBytes: 10 ** 12,
  downloadBytesPerDay: 10 ** 12,
  bucket: "rendr-data-1-us-east-1",
  region: "us-east-1",
  version: "dev",
};

async function world(balanceMicros = 50_000_000) {
  const clock = new FakeClock();
  const store = new MemoryAccountStore();
  const cloud = new FakeCloud(clock);
  const server = createGpuServer({ store, cloud, clock, settings: SETTINGS, log: () => {} });
  store.accounts.set(MIA, { userId: MIA, email: "mia@example.com", balanceMicros });
  const { token } = await new ApiKeys({ store, clock }).create(MIA, "rendr on test");
  let failPart: number | undefined;
  const parts: number[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.startsWith(SETTINGS.publicUrl)) return server.handle(new Request(url, init));
    const part = /\/part\?.*number=(\d+)/.exec(url)?.[1];
    if (part) {
      if (Number(part) === failPart) {
        failPart = undefined;
        throw new TypeError("fetch failed");
      }
      parts.push(Number(part));
    }
    return cloud.storage.s3Fetch(input as string, init);
  };
  const account = { withKey: <T>(call: (key: string) => Promise<T>) => call(token) };
  const gpu = createGpu({ ...DEFAULT_CONFIG, gpuUrl: SETTINGS.publicUrl, machine: "g6.xlarge" }, { account, fetch: fetchFn });
  const storage = new RendrStorage(new GpuApi({ gpuUrl: SETTINGS.publicUrl, account, fetch: fetchFn }), fetchFn);
  return { clock, store, cloud, server, gpu, storage, parts, failNextPart: (number: number) => (failPart = number) };
}

test("a project starts on the server: its records in the customer's folder, its machine tagged and alarmed", async () => {
  const { gpu, cloud } = await world();
  const { projectId } = await gpu.projects.init("Shot");
  assert.ok(cloud.storage.objects.has(`projects/${MIA}/${projectId}/project.json`));
  assert.ok(cloud.storage.objects.has(`projects/${MIA}/${projectId}/machine/project-machine.py`));
  const [launch] = cloud.launches;
  assert.equal(launch!.owner, MIA);
  assert.equal(launch!.jobId, projectId);
  assert.ok(launch!.startupScript.includes(`PROJECT_URL="${STORAGE_PROXY_ADDRESS}/projects/${projectId}"`), "machines reach their files through their storage proxy");
  assert.equal(cloud.alarm.ensured.length, 1, "the server made its alarm");
  const status = await gpu.projects.follow(projectId, { waitMs: 0 });
  assert.deepEqual([status.projectId, status.action, status.done], [projectId, "init", false], "status reads through the server too");
});

test("a customer with less than $10 is told to top up, and nothing starts", async () => {
  const { gpu, cloud } = await world(4_000_000);
  await assert.rejects(gpu.projects.init("Shot"), (error) => error instanceof CloudError && error.code === "balance" && /\$4\.00.*rendr\.test\/dashboard/.test(error.message));
  await assert.rejects(gpu.service.start({ waitMs: 0 }), (error) => error instanceof CloudError && error.code === "balance");
  assert.equal(cloud.launches.length, 0);
});

test("a plain GPU machine starts, shows, and stops through the server", async () => {
  const { gpu, cloud } = await world();
  const started = await gpu.service.start({ waitMs: 0 });
  assert.equal(started.state, "starting");
  assert.equal(cloud.launches[0]!.kind, "gpu");
  assert.match(cloud.launches[0]!.startupScript, /^#!\/bin\/bash\n# rendr: this machine's storage/);
  assert.equal((await gpu.service.status()).machineId, cloud.machines[0]!.id);
  await gpu.service.stop({ waitMs: 0 });
  assert.equal(cloud.machines[0]!.state, "terminated");
});

test("a big upload stopped part way carries on from the parts S3 kept, and downloads resume too", async () => {
  const { storage, cloud, store, parts, failNextPart } = await world();
  const folder = mkdtempSync(join(tmpdir(), "rendr-e2e-"));
  const file = join(folder, "fluid.vdb");
  const content = randomBytes(40 * 1024 * 1024 + 123);
  writeFileSync(file, content);
  failNextPart(2);
  await assert.rejects(storage.upload("projects/p-1/files/fluid.vdb", file, { resume: true }), (error) => error instanceof CloudError && error.code === "unreachable");
  const sentFirst = [...parts];
  await storage.upload("projects/p-1/files/fluid.vdb", file, { resume: true });
  const sentAgain = parts.slice(sentFirst.length);
  assert.ok(sentAgain.includes(2), "the part that failed is sent");
  assert.ok(sentFirst.every((part) => !sentAgain.includes(part)), `parts S3 kept aren't sent again (${sentFirst} then ${sentAgain})`);
  assert.ok(cloud.storage.objects.get(`projects/${MIA}/p-1/files/fluid.vdb`)!.body.equals(content));
  assert.equal(store.stored.get(MIA), content.length, "counted once, at its size, though it took two tries");
  assert.equal(store.uploads.size, 0);

  const target = join(folder, "back.vdb");
  writeFileSync(`${target}.part`, content.subarray(0, 1000));
  writeFileSync(`${target}.part.etag`, cloud.storage.objects.get(`projects/${MIA}/p-1/files/fluid.vdb`)!.etag);
  await storage.download("projects/p-1/files/fluid.vdb", target);
  assert.ok(readFileSync(target).equals(content));
  assert.equal(store.downloads.get(MIA)?.bytes, content.length - 1000, "only what was left to fetch is counted");
});
