import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { CloudError, formatJobProgress, formatRenderPlan, RenderJobs, splitFrames, type GpuImage, type SceneCheck, type SceneReport } from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeJobMachines, FakeNetwork, FakePacker, FakeStorage } from "../cloud/fakes.ts";

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready" };
const MP4 = { container: "MPEG4", codec: "H264", audioCodec: "AAC" };

function sceneFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "rendr-job-test-"));
  writeFileSync(join(folder, "shot.blend"), "BLENDER-v502");
  return folder;
}

function check(folder: string, overrides: Partial<SceneReport> = {}, readyToRender = true): SceneCheck {
  const report: SceneReport = {
    file: join(folder, "shot.blend"),
    fileSizeBytes: 12,
    blenderVersion: "5.2.2",
    savedWithVersion: "5.2",
    scene: "Scene",
    engine: "CYCLES",
    frameStart: 1,
    frameEnd: 250,
    frameStep: 1,
    fps: 30,
    resolution: { x: 1920, y: 1080, percentage: 100 },
    samples: 64,
    cyclesDevice: "GPU",
    hasCamera: true,
    outputFormat: "PNG",
    video: null,
    usesSequencer: false,
    hasAudio: false,
    objectCount: 3,
    externalFiles: [],
    simulations: [],
    notes: [],
    ...overrides,
  };
  return { report, issues: [], estimate: { machines: 1, gpuHours: 0, costUsd: 0, wallMinutes: 0 }, readyToRender, summary: "" };
}

function world() {
  const clock = new FakeClock();
  const machines = new FakeJobMachines();
  const images = new FakeImages();
  images.images = [READY];
  const network = new FakeNetwork();
  network.firewall = "sg-1";
  const storage = new FakeStorage();
  const alarm = new FakeAlarm();
  const packer = new FakePacker();
  const jobs = new RenderJobs(
    { machines, images, network, storage, alarm, packer },
    { machineType: "g7e.2xlarge", vcpuQuota: 32, idleStopMinutes: 15, pollMs: 1000, clock },
  );
  return { clock, machines, images, storage, alarm, packer, jobs };
}

test("splitFrames gives each machine a contiguous run, as even as possible", () => {
  assert.deepEqual(splitFrames(1, 1, 10, 3), [
    { start: 1, end: 4, frames: 4 },
    { start: 5, end: 7, frames: 3 },
    { start: 8, end: 10, frames: 3 },
  ]);
  assert.deepEqual(splitFrames(0, 2, 5, 2), [
    { start: 0, end: 4, frames: 3 },
    { start: 6, end: 8, frames: 2 },
  ]);
});

test("plan splits the frames, picks where they go, and lists what Blender can't pack", () => {
  const folder = sceneFolder();
  mkdirSync(join(folder, "blendcache_shot"));
  writeFileSync(join(folder, "blendcache_shot", "cloth_000001_00.bphys"), "x");
  const sim = { kind: "point_cache" as const, owner: "Flag / Cloth", baked: true, onDisk: true, path: join(folder, "blendcache_shot"), exists: true };

  const plan = world().jobs.plan({ check: check(folder, { simulations: [sim], outputFormat: "FFMPEG", video: MP4 }) });
  assert.equal(plan.frameCount, 250);
  // About 100 frames per machine.
  assert.deepEqual(plan.chunks.map((chunk) => [chunk.start, chunk.end]), [[1, 84], [85, 167], [168, 250]]);
  assert.equal(plan.outDir, join(folder, "renders", "shot"));
  assert.deepEqual(plan.uploads, ["blendcache_shot/cloth_000001_00.bphys"]);
  assert.deepEqual(plan.video, MP4);
  assert.match(formatRenderPlan(plan), /Video {5}MPEG4 \(H264, AAC sound\), joined from PNG frames/);
});

test("plan renders an unbaked simulation on one machine, and honours --frames and --machines", () => {
  const folder = sceneFolder();
  const { jobs } = world();
  const unbaked = { kind: "point_cache" as const, owner: "Flag / Cloth", baked: false, onDisk: false, path: null, exists: null };
  assert.equal(jobs.plan({ check: check(folder, { simulations: [unbaked] }), machines: 3 }).chunks.length, 1);

  const plan = jobs.plan({ check: check(folder), frames: { start: 10, end: 19 }, machines: 2 });
  assert.deepEqual(plan.chunks.map((chunk) => [chunk.start, chunk.end]), [[10, 14], [15, 19]]);
});

test("plan refuses scenes that aren't ready and machine counts over the quota", () => {
  const folder = sceneFolder();
  const { jobs } = world();
  assert.throws(() => jobs.plan({ check: check(folder, {}, false) }), (error: CloudError) => error.code === "scene-not-ready");
  assert.throws(() => jobs.plan({ check: check(folder), machines: 5 }), (error: CloudError) => error.code === "quota");
});

test("start packs and uploads the scene, then starts one machine per chunk with its frames", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines, packer, storage } = world();
  const plan = jobs.plan({ check: check(folder), machines: 2 });

  const id = await jobs.start(plan);

  assert.match(id, /^20261118-100000-[0-9a-f]{4}$/);
  assert.deepEqual(storage.routes, ["vpce-1"]);
  assert.deepEqual(packer.packed, [join(folder, "shot.blend")]);
  assert.equal(await storage.read(`jobs/${id}/scene/scene.blend`), "BLENDER-v502");
  assert.deepEqual(JSON.parse((await storage.read(`jobs/${id}/scene/manifest.json`))!), { blend: "shot.blend", files: [] });
  assert.equal(machines.launched.length, 2);
  assert.match(machines.launched[1]!.startupScript, /^JOB_URL="https:\/\/rendr-1-us-east-1\.s3\.us-east-1\.amazonaws\.com\/jobs\/[0-9a-f-]+"$/m);
  assert.match(machines.launched[1]!.startupScript, /^FRAME_START="126"$/m);
  assert.match(machines.launched[1]!.startupScript, /^CHUNKS="2"$/m);
  assert.match(machines.launched[1]!.startupScript, /^JOB_END="250"$/m);
  assert.match(machines.launched[1]!.startupScript, /^VIDEO="0"$/m);
  assert.deepEqual(alarm.ensured.map(([, minutes, then]) => [minutes, then]), [[30, "remove"], [30, "remove"]]);
  const record = JSON.parse((await storage.read(`jobs/${id}/job.json`))!);
  assert.deepEqual(record.chunks.map((chunk: { machineId: string }) => chunk.machineId), ["i-job-1", "i-job-2"]);
});

test("when AWS runs out of machines part way, start deletes the ones it started", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines } = world();
  machines.free = 1;
  const messages: string[] = [];

  await assert.rejects(
    jobs.start(jobs.plan({ check: check(folder), machines: 2 }), (message) => messages.push(message)),
    (error: CloudError) => error.code === "no-capacity",
  );
  assert.deepEqual(machines.removed, ["i-job-1"]);
  assert.deepEqual(alarm.removed, ["i-job-1"]);
  assert.equal(messages.at(-1), "Deleted the machine already started, so nothing is left running.");
});

test("start refuses without a ready GPU image", async () => {
  const folder = sceneFolder();
  const { images, jobs } = world();
  images.images = [];
  await assert.rejects(jobs.start(jobs.plan({ check: check(folder) })), (error: CloudError) => error.code === "not-set-up");
});

test("follow downloads frames as they arrive and finishes when every machine reports", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder), frames: { start: 1, end: 2 }, machines: 1 }));

  await storage.write(`jobs/${id}/chunks/0.status`, "rendering");
  await storage.write(`jobs/${id}/frames/0001.png`, "frame 1");
  const early = await jobs.follow(id);
  assert.equal(early.done, false);
  assert.equal(early.chunks[0]?.state, "rendering");
  assert.deepEqual(alarm.removed, []);
  assert.equal(readFileSync(join(folder, "renders", "shot", "0001.png"), "utf8"), "frame 1");

  await storage.write(`jobs/${id}/frames/0002.png`, "frame 2");
  await storage.write(`jobs/${id}/chunks/0.status`, "done");
  machines.machines = [];
  const done = await jobs.follow(id);
  assert.equal(done.ok, true);
  assert.equal(done.framesDownloaded, 2);
  assert.ok(existsSync(join(folder, "renders", "shot", "0002.png")));
  assert.deepEqual(alarm.removed, ["i-job-1"]);
});

test("follow reports a chunk whose machine vanished without finishing", async () => {
  const folder = sceneFolder();
  const { clock, jobs, machines, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder), machines: 1 }));
  await storage.write(`jobs/${id}/chunks/0.status`, "rendering");
  machines.machines = [];

  assert.equal((await jobs.follow(id)).done, false, "a machine missing just after launch may not be listed yet");
  clock.time += 10 * 60_000;
  const progress = await jobs.follow(id);
  assert.equal(progress.done, true);
  assert.equal(progress.ok, false);
  assert.match(progress.chunks[0]?.failure ?? "", /switched off/);
});

test("follow passes on a machine's own failure", async () => {
  const folder = sceneFolder();
  const { jobs, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder), machines: 1 }));
  await storage.write(`jobs/${id}/chunks/0.status`, "failed Blender stopped with code 3");
  const progress = await jobs.follow(id);
  assert.equal(progress.chunks[0]?.failure, "Blender stopped with code 3");
});

test("a video job downloads just the video, once the last machine has made it", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder, { outputFormat: "FFMPEG", video: MP4 }), frames: { start: 1, end: 2 }, machines: 2 }));
  assert.match(machines.launched[0]!.startupScript, /^VIDEO="1"$/m);
  const out = join(folder, "renders", "shot");

  await storage.write(`jobs/${id}/frames/0001.png`, "frame 1");
  await storage.write(`jobs/${id}/chunks/0.status`, "done");
  const rendering = await jobs.follow(id);
  assert.deepEqual([rendering.done, rendering.framesRendered, rendering.framesDownloaded, rendering.video?.state], [false, 1, 0, "waiting"]);
  assert.equal(existsSync(join(out, "0001.png")), false);

  await storage.write(`jobs/${id}/frames/0002.png`, "frame 2");
  await storage.write(`jobs/${id}/chunks/1.status`, "done");
  await storage.write(`jobs/${id}/video.status`, "encoding");
  const encoding = await jobs.follow(id);
  assert.deepEqual([encoding.done, encoding.video?.state], [false, "encoding"]);
  assert.match(formatJobProgress(encoding), /2 of 2 frames rendered[\s\S]*Video {2}being made from the frames/);

  await storage.write(`jobs/${id}/video/shot-0001-0002.mp4`, "video");
  await storage.write(`jobs/${id}/video.status`, "done");
  machines.machines = [];
  const done = await jobs.follow(id);
  assert.deepEqual([done.done, done.ok, done.video?.state], [true, true, "done"]);
  assert.equal(done.video?.file, join(out, "shot-0001-0002.mp4"));
  assert.equal(readFileSync(join(out, "shot-0001-0002.mp4"), "utf8"), "video");
  assert.equal(existsSync(join(out, "0001.png")), false, "frames stay in storage");
  assert.deepEqual(alarm.removed, ["i-job-1", "i-job-2"]);
});

test("when the video fails, follow downloads the frames instead", async () => {
  const folder = sceneFolder();
  const { jobs, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder, { outputFormat: "FFMPEG", video: MP4 }), frames: { start: 1, end: 1 }, machines: 1 }));
  await storage.write(`jobs/${id}/frames/0001.png`, "frame 1");
  await storage.write(`jobs/${id}/chunks/0.status`, "done");
  await storage.write(`jobs/${id}/video.status`, "failed Blender stopped with code 3; see video.log");

  const progress = await jobs.follow(id);
  assert.deepEqual([progress.done, progress.ok, progress.framesDownloaded], [true, false, 1]);
  assert.equal(progress.video?.failure, "Blender stopped with code 3; see video.log");
  assert.ok(existsSync(join(folder, "renders", "shot", "0001.png")));
});

test("a video job whose machine vanished while making the video has failed", async () => {
  const folder = sceneFolder();
  const { jobs, machines, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder, { outputFormat: "FFMPEG", video: MP4 }), frames: { start: 1, end: 1 }, machines: 1 }));
  await storage.write(`jobs/${id}/chunks/0.status`, "done");
  await storage.write(`jobs/${id}/video.status`, "encoding");
  assert.equal((await jobs.follow(id)).video?.state, "encoding");

  machines.machines = [];
  const progress = await jobs.follow(id);
  assert.deepEqual([progress.done, progress.ok], [true, false]);
  assert.match(progress.video?.failure ?? "", /switched off before the video was made/);
});

test("cancel deletes the job's machines and their alarms", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder), machines: 2 }));
  assert.deepEqual(await jobs.cancel(id), ["i-job-1", "i-job-2"]);
  assert.deepEqual(machines.removed, ["i-job-1", "i-job-2"]);
  assert.deepEqual(alarm.removed, ["i-job-1", "i-job-2"]);
  await assert.rejects(jobs.cancel("no-such-job"), (error: CloudError) => error.code === "no-such-job");
});
