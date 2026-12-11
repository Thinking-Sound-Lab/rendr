import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  CloudError,
  IMAGE_VERSION,
  formatJobProgress,
  formatRenderPlan,
  guessFrameTimes,
  RenderJobs,
  renderTimesKey,
  splitFrames,
  type GpuImage,
  type SceneCheck,
  type SceneReport,
} from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeJobMachines, FakeNetwork, FakePacker, FakeStorage, FakeTimes } from "../cloud/fakes.ts";

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready", version: IMAGE_VERSION };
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
  const estimate = { machines: 1, gpuHours: 0, costUsd: 0, wallMinutes: 0 };
  return { report, issues: [], times: guessFrameTimes(report), estimate, estimateLow: estimate, readyToRender, summary: "" };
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
  const times = new FakeTimes();
  const jobs = new RenderJobs(
    { machines, images, network, storage, alarm, packer, times },
    { machineType: "g7e.2xlarge", vcpuQuota: 32, idleStopMinutes: 15, pollMs: 1000, clock },
  );
  return { clock, machines, images, storage, alarm, packer, times, jobs };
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
  // Untimed Cycles frames might take 30 s each: two hours of rendering, so as many machines as the quota allows.
  assert.deepEqual(plan.chunks.map((chunk) => [chunk.start, chunk.end]), [[1, 63], [64, 126], [127, 188], [189, 250]]);
  assert.equal(plan.outDir, join(folder, "renders", "shot"));
  assert.deepEqual(plan.uploads, ["blendcache_shot/cloth_000001_00.bphys"]);
  assert.deepEqual(plan.video, MP4);
  assert.match(formatRenderPlan(plan), /Video {5}MPEG4 \(H264, AAC sound\), joined from PNG frames/);
});

test("plan gives a guessed range until the scene is timed, then the measured cost", () => {
  const folder = sceneFolder();
  const { jobs, times } = world();
  const guessed = jobs.plan({ check: check(folder) });
  assert.deepEqual([guessed.times.low, guessed.times.high, guessed.times.measured], [5, 30, undefined]);
  assert.ok(guessed.estimateLow.costUsd < guessed.estimate.costUsd);
  assert.ok(guessed.testCostUsd !== null && guessed.testCostUsd < 1);
  const text = formatRenderPlan(guessed);
  assert.match(text, /Cost \$\d+\.\d\d–\$\d+\.\d\d and \d+–\d+ min if frames take 5–30 s, a guess for Cycles on RTX PRO 6000 Blackwell/);
  assert.match(text, /time 4 of its frames on one machine \(about \$0\.\d\d\): rendr render ".*shot\.blend" --test --yes/);

  const report = check(folder).report;
  times.record(renderTimesKey(report, "g7e.2xlarge"), { secondsPerFrame: 8, startupMinutes: 4, frames: 4, jobId: "20261122-100000-abcd", measuredAt: "2026-11-22T10:10:00.000Z" });
  const measured = jobs.plan({ check: check(folder) });
  assert.equal(measured.times.measured?.jobId, "20261122-100000-abcd");
  assert.equal(measured.estimate.costUsd, measured.estimateLow.costUsd);
  // 250 frames × 8 s is 33 minutes of rendering: 4 machines, each starting for 4 minutes.
  assert.equal(measured.chunks.length, 4);
  assert.equal(measured.estimate.wallMinutes, 4 + (250 * 8) / 60 / 4);
  assert.equal(measured.testCostUsd, null);
  assert.match(formatRenderPlan(measured), /Cost about \$\d+\.\d\d and 13 min: frames take 8 s, as render 20261122-100000-abcd measured on 2026-11-22\./);

  // Other settings, or another machine type, render at another speed.
  assert.equal(jobs.plan({ check: check(folder, { samples: 256 }) }).times.measured, undefined);
});

test("a test plan renders a few frames from across the range on one machine, without the video", () => {
  const folder = sceneFolder();
  const plan = world().jobs.plan({ check: check(folder, { frameEnd: 475, outputFormat: "FFMPEG", video: MP4 }), machines: 3, test: true });
  assert.deepEqual(plan.frames, { start: 1, end: 475, step: 158 });
  assert.equal(plan.frameCount, 4);
  assert.deepEqual(plan.chunks, [{ start: 1, end: 475, frames: 4 }]);
  assert.equal(plan.video, null);
  assert.equal(plan.outDir, join(folder, "renders", "shot", "test"));
  assert.equal(plan.testCostUsd, null);
  assert.match(plan.notes[0] ?? "", /^A test: 4 frames from 1–475/);

  const short = world().jobs.plan({ check: check(folder, { frameEnd: 3 }), test: true });
  assert.deepEqual([short.frames, short.frameCount], [{ start: 1, end: 3, step: 1 }, 3]);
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
  assert.match(machines.launched[1]!.startupScript, /^CHUNK="1"$/m);
  assert.match(machines.launched[1]!.startupScript, /^VIDEO="0"$/m);
  // The machines learn their frames once every machine has started.
  assert.deepEqual(JSON.parse((await storage.read(`jobs/${id}/chunks.json`))!), { start: 1, end: 250, step: 1, chunks: [[1, 125], [126, 250]] });
  assert.deepEqual(alarm.ensured.map(([, minutes, then]) => [minutes, then]), [[30, "remove"], [30, "remove"]]);
  const record = JSON.parse((await storage.read(`jobs/${id}/job.json`))!);
  assert.deepEqual(record.chunks.map((chunk: { machineId: string }) => chunk.machineId), ["i-job-1", "i-job-2"]);
  assert.match((await storage.read(`jobs/${id}/render-blender.py`)) ?? "", /def render_frames\(/, "the machines' Blender side is in storage");
});

test("when AWS runs out of machines part way, the ones it gave share the frames", async () => {
  const folder = sceneFolder();
  const { jobs, machines, storage } = world();
  machines.free = 2;
  const messages: string[] = [];

  const id = await jobs.start(jobs.plan({ check: check(folder), machines: 4 }), (message) => messages.push(message));
  assert.deepEqual(machines.removed, []);
  assert.deepEqual(JSON.parse((await storage.read(`jobs/${id}/chunks.json`))!).chunks, [[1, 125], [126, 250]]);
  const record = JSON.parse((await storage.read(`jobs/${id}/job.json`))!);
  assert.deepEqual(
    record.chunks.map((chunk: { start: number; end: number; machineId: string }) => [chunk.start, chunk.end, chunk.machineId]),
    [[1, 125, "i-job-1"], [126, 250, "i-job-2"]],
  );
  assert.equal(messages.at(-1), "Only 2 of the 4 g7e.2xlarge machines could start (AWS's free machines), so those 2 share all 250 frames. It takes longer, for about the same cost.");
  assert.deepEqual((await jobs.follow(id)).chunks.map((chunk) => chunk.state), ["starting", "starting"]);
});

test("when rendr's limit for one account stops a job part way, the message says so rather than blaming AWS", async () => {
  const folder = sceneFolder();
  const { jobs, machines } = world();
  machines.allowed = 1;
  const messages: string[] = [];
  await jobs.start(jobs.plan({ check: check(folder), machines: 2 }), (message) => messages.push(message));
  assert.match(messages.at(-1)!, /^Only 1 of the 2 g7e\.2xlarge machines could start \(rendr's limit for one account\), so that machine renders all 250 frames/);
});

test("when AWS has no machines free, start fails and leaves nothing running", async () => {
  const folder = sceneFolder();
  const { jobs, machines } = world();
  machines.free = 0;
  await assert.rejects(jobs.start(jobs.plan({ check: check(folder), machines: 2 })), (error: CloudError) => error.code === "no-capacity");
  assert.deepEqual(machines.machines, []);
});

test("when one machine can't be deleted, start still deletes the others and reports what stopped it", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines } = world();
  machines.undeletable.add("i-job-1");
  const messages: string[] = [];
  let started = 0;
  const start = jobs.start(jobs.plan({ check: check(folder), machines: 3 }), (message) => {
    messages.push(message);
    // The third machine's alarm fails.
    if (message.startsWith("Started") && ++started === 2) alarm.fail = true;
  });

  await assert.rejects(start, /not allowed to create alarms/);
  assert.deepEqual(machines.removed, ["i-job-3", "i-job-2"]);
  assert.match(messages.at(-1)!, /^Couldn't delete i-job-1: it switches itself off after \d+ minutes with nothing to do\.$/);
});

test("when a machine can't get its backstop alarm, start deletes every machine it started", async () => {
  const folder = sceneFolder();
  const { alarm, jobs, machines, storage } = world();
  const messages: string[] = [];
  const start = jobs.start(jobs.plan({ check: check(folder), machines: 2 }), (message) => {
    messages.push(message);
    // The second machine's alarm fails.
    if (message.startsWith("Started")) alarm.fail = true;
  });

  await assert.rejects(start, /not allowed to create alarms/);
  assert.deepEqual(machines.removed, ["i-job-2", "i-job-1"]);
  // i-job-2's alarm may be half made, so it is deleted with its machine; i-job-1's with the job.
  assert.deepEqual(alarm.removed, ["i-job-2", "i-job-1"]);
  assert.equal(messages.at(-1), "Deleted the machine already started, so nothing is left running.");
  assert.equal([...storage.files.keys()].some((key) => key.endsWith("/chunks.json")), false, "no machine was told to render");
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
  assert.match(progress.chunks[0]?.failure ?? "", /switched itself off/);
});

test("a finished job remembers how long its frames took, so the next plan for the scene is measured", async () => {
  const folder = sceneFolder();
  const { clock, jobs, machines, storage, times } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder), frames: { start: 1, end: 6 }, machines: 2 }));
  // Each machine booted 100 s before its first frame and then wrote one every 8 s (the first taking 70 s more).
  const boot = 1_800_000_000;
  for (const chunk of [0, 1]) {
    const frames = [boot + 178, boot + 186, boot + 194];
    await storage.write(`jobs/${id}/chunks/${chunk}.times`, JSON.stringify({ booted: boot, started: boot + 20, rendering: boot + 100, frames }));
    await storage.write(`jobs/${id}/chunks/${chunk}.status`, "done");
  }
  await storage.write(`jobs/${id}/chunks/1.times`, "not json");
  for (const frame of [1, 2, 3, 4, 5, 6]) await storage.write(`jobs/${id}/frames/000${frame}.png`, "frame");
  machines.machines = [];
  clock.time += 60_000;

  assert.equal((await jobs.follow(id)).ok, true);
  const key = renderTimesKey(check(folder).report, "g7e.2xlarge");
  // Startup: 178 s to the first frame, less its own 8 s, plus half a minute AWS bills unseen.
  assert.deepEqual(times.get(key), { secondsPerFrame: 8, startupMinutes: 3.3, frames: 3, jobId: id, measuredAt: "2026-11-18T10:01:00.000Z" });
  assert.match(formatRenderPlan(jobs.plan({ check: check(folder) })), /frames take 8 s, as render .* measured on 2026-11-18/);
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

test("follow downloads for a minute at most, and isn't done until the frames are all here", async () => {
  const folder = sceneFolder();
  const { clock, jobs, machines, storage } = world();
  const id = await jobs.start(jobs.plan({ check: check(folder), frames: { start: 1, end: 10 }, machines: 1 }));
  for (let frame = 1; frame <= 10; frame++) await storage.write(`jobs/${id}/frames/${String(frame).padStart(4, "0")}.png`, `frame ${frame}`);
  await storage.write(`jobs/${id}/chunks/0.status`, "done");
  machines.machines = [];
  // Each download takes a minute and a second.
  const download = storage.download.bind(storage);
  storage.download = async (key: string, file: string) => {
    await new Promise((resolve) => setImmediate(resolve));
    clock.time += 61_000;
    return download(key, file);
  };
  const first = await jobs.follow(id);
  assert.deepEqual([first.done, first.downloadsPending, first.framesDownloaded], [false, true, 8]);
  assert.match(formatJobProgress(first), /More is ready to download/);
  const second = await jobs.follow(id);
  assert.deepEqual([second.done, second.ok, second.downloadsPending, second.framesDownloaded], [true, true, false, 10]);
});
