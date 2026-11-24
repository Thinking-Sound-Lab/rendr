import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { CloudError, CloudProjects, formatProjectCancel, formatProjectPlan, formatProjectRun, formatProjectStop, MACHINES, type GpuImage } from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeJobMachines, FakeNetwork, FakeStorage } from "../cloud/fakes.ts";

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready" };
const GPU = MACHINES["g7e.2xlarge"];

function world() {
  const clock = new FakeClock();
  const machines = new FakeJobMachines();
  const images = new FakeImages();
  images.images = [READY];
  const network = new FakeNetwork();
  network.firewall = "sg-1";
  const storage = new FakeStorage();
  const alarm = new FakeAlarm();
  const projects = new CloudProjects(
    { machines, images, network, storage, alarm },
    { machineType: "g7e.2xlarge", idleStopMinutes: 15, pollMs: 1000, cancelWaitMs: 4000, clock },
  );
  return { clock, machines, images, network, storage, alarm, projects };
}
type World = ReturnType<typeof world>;

/** What the project's machine writes when it finishes a run. */
async function finish(w: World, projectId: string, runId: string, status = "done"): Promise<void> {
  await w.storage.write(`projects/${projectId}/runs/${runId}/status`, status);
}

/** A project whose init has saved its scene. Its GPU machine is still on. */
async function readyProject(w: World): Promise<string> {
  const { projectId, runId } = await w.projects.init();
  await w.storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await finish(w, projectId, runId);
  return projectId;
}

function runRecord(w: Pick<World, "storage">, projectId: string, runId: string) {
  return JSON.parse(w.storage.files.get(`projects/${projectId}/runs/${runId}/run.json`)!.toString());
}

function folder(): string {
  return mkdtempSync(join(tmpdir(), "rendr-project-"));
}

test("plan describes the project's GPU machine, that it stays on and is billed, and starts nothing", () => {
  const { machines, projects } = world();
  const plan = projects.plan("init");
  assert.equal(plan.machineType, "g7e.2xlarge");
  assert.equal(plan.usdPerHour, GPU.onDemandUsdPerHour);
  assert.match(formatProjectPlan(plan), /stays on for the next step and switches itself off after 15 minutes/);
  assert.match(formatProjectPlan(plan), /billed the whole time it's on/);
  assert.match(formatProjectPlan(plan), /Nothing has been started/);
  assert.match(formatProjectPlan(projects.plan("preview")), /on the GPU with the scene's own engine/);
  assert.match(formatProjectPlan(projects.plan("render")), /Add --yes to render the frames/);
  assert.equal(machines.launched.length, 0);
});

test("init records the project and starts its GPU machine, which finds the run by the project", async () => {
  const { alarm, machines, projects, storage } = world();
  const { projectId, runId } = await projects.init("Shot");

  assert.match(projectId, /^p-20261118-100000-[0-9a-f]{4}$/);
  const project = JSON.parse((await storage.read(`projects/${projectId}/project.json`))!);
  assert.equal(project.name, "Shot");
  assert.equal(project.latestRun, runId);
  assert.equal(project.machineType, "g7e.2xlarge");
  assert.equal(machines.launched.length, 1);
  const [launch] = machines.launched;
  assert.equal(launch!.machineType, "g7e.2xlarge");
  assert.equal(launch!.imageId, "ami-gpu");
  assert.equal(launch!.jobId, projectId, "the machine is the project's, not one run's");
  assert.match(launch!.startupScript, new RegExp(`^PROJECT_URL="https://rendr-1-us-east-1\\.s3\\.us-east-1\\.amazonaws\\.com/projects/${projectId}"$`, "m"));
  assert.ok((await storage.read(`projects/${projectId}/machine/render-blender.py`))?.includes("def still("), "its Blender side is in storage");
  assert.equal(runRecord({ storage }, projectId, runId).machineId, "i-job-1");
  assert.deepEqual(alarm.ensured, [["i-job-1", 30, "remove"]]);

  const early = await projects.follow(projectId);
  assert.equal(early.done, false);
  assert.match(formatProjectRun(early), /\(not saved yet\)/);
  assert.match(formatProjectRun(early), /Its GPU machine is on, at \$3\.36\/hour/);
});

test("the next steps go to the machine that's on: nothing else starts", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const progress: string[] = [];
  const exec = await w.projects.exec(projectId, "import bpy\nprint('cube')\n", (message) => progress.push(message));
  assert.equal(w.machines.launched.length, 1);
  assert.equal(runRecord(w, projectId, exec.runId).machineId, "i-job-1");
  assert.match(progress.join("\n"), /Using i-job-1, the project's GPU machine, which is already on/);
  assert.equal(await w.storage.read(`projects/${projectId}/runs/${exec.runId}/script.py`), "import bpy\nprint('cube')\n");

  await w.storage.write(`projects/${projectId}/scene.blend`, "BLENDER-new");
  await finish(w, projectId, exec.runId);
  await w.storage.write(`projects/${projectId}/runs/${exec.runId}/stdout`, "cube\n");
  const done = await w.projects.follow(projectId);
  assert.equal(done.ok, true);
  assert.equal(done.stdout, "cube\n");
  assert.match(formatProjectRun(done), /the script ran and the scene was saved/);
  assert.deepEqual(w.alarm.removed, [], "the machine's alarm stays while it's on");

  const preview = await w.projects.preview(projectId, 4);
  assert.equal(w.machines.launched.length, 1);
  assert.equal(runRecord(w, projectId, preview.runId).frame, 4);
});

test("a step's files are in storage before the project names the step, since the machine starts on it at once", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const writeIf = w.storage.writeIf.bind(w.storage);
  const seen: boolean[] = [];
  w.storage.writeIf = async (key, text, version) => {
    const runId = JSON.parse(text).latestRun;
    seen.push(w.storage.files.has(`projects/${projectId}/runs/${runId}/script.py`) && w.storage.files.has(`projects/${projectId}/runs/${runId}/run.json`));
    return writeIf(key, text, version);
  };
  await w.projects.exec(projectId, "import bpy\n");
  assert.deepEqual(seen, [true]);
});

test("once the machine has switched itself off, the next step starts another", async () => {
  const w = world();
  const projectId = await readyProject(w);
  w.machines.machines = [];
  const exec = await w.projects.exec(projectId, "import bpy\n");
  assert.equal(w.machines.launched.length, 2);
  assert.equal(w.machines.launched[1]!.jobId, projectId);
  assert.equal(runRecord(w, projectId, exec.runId).machineId, "i-job-2");
});

test("a preview downloads once, wherever it's asked to go", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.preview(projectId);
  await w.storage.write(`projects/${projectId}/runs/${runId}/preview.png`, "PNG");
  await finish(w, projectId, runId);
  let downloads = 0;
  const download = w.storage.download.bind(w.storage);
  w.storage.download = async (key: string, file: string) => {
    downloads++;
    return download(key, file);
  };
  const image = join(folder(), "frame.png");
  const done = await w.projects.follow(projectId, { out: image });
  assert.equal(done.image, image);
  assert.equal(readFileSync(image, "utf8"), "PNG");
  assert.match(formatProjectRun(done), /preview saved to/);
  await w.projects.follow(projectId, { out: image });
  assert.equal(downloads, 1);
});

test("a render's frames download as the machine writes them", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.render(projectId, { start: 1, end: 4 });
  assert.deepEqual(runRecord(w, projectId, runId).frames, { start: 1, end: 4 });
  const run = `projects/${projectId}/runs/${runId}`;
  await w.storage.write(`${run}/render.json`, JSON.stringify({ start: 1, end: 4, step: 1, video: false }));
  await w.storage.write(`${run}/frames/0001.png`, "F1");
  await w.storage.write(`${run}/frames/0002.png`, "F2");
  const out = folder();

  const halfway = await w.projects.follow(projectId, { out });
  assert.equal(halfway.done, false);
  assert.deepEqual([halfway.render?.framesRendered, halfway.render?.framesTotal, halfway.render?.framesDownloaded], [2, 4, 2]);
  assert.match(formatProjectRun(halfway), /2 of 4 frames rendered/);

  await w.storage.write(`${run}/frames/0003.png`, "F3");
  await w.storage.write(`${run}/frames/0004.png`, "F4");
  await finish(w, projectId, runId);
  const done = await w.projects.follow(projectId, { out });
  assert.equal(done.ok, true);
  assert.deepEqual(readdirSync(out).sort(), ["0001.png", "0002.png", "0003.png", "0004.png"]);
  assert.match(formatProjectRun(done), /the render is done/);
});

test("a render of a scene that saves a video downloads just the video, or the frames if the video failed", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.render(projectId);
  const run = `projects/${projectId}/runs/${runId}`;
  await w.storage.write(`${run}/render.json`, JSON.stringify({ start: 1, end: 2, step: 1, video: true }));
  await w.storage.write(`${run}/frames/0001.png`, "F1");
  await w.storage.write(`${run}/frames/0002.png`, "F2");
  await w.storage.write(`${run}/video.status`, "done");
  await w.storage.write(`${run}/video/scene-0001-0002.mp4`, "MP4");
  await finish(w, projectId, runId);
  const out = folder();
  const done = await w.projects.follow(projectId, { out });
  assert.equal(done.render?.videoFile, join(out, "scene-0001-0002.mp4"));
  assert.deepEqual(readdirSync(out), ["scene-0001-0002.mp4"]);
  assert.match(formatProjectRun(done), /Video saved to/);

  await w.storage.write(`${run}/video.status`, "failed Blender stopped with code 1");
  w.storage.files.delete(`${run}/video/scene-0001-0002.mp4`);
  const other = folder();
  const failed = await w.projects.follow(projectId, { out: other });
  assert.equal(failed.render?.videoFailure, "Blender stopped with code 1");
  assert.deepEqual(readdirSync(other).sort(), ["0001.png", "0002.png"]);
  assert.match(formatProjectRun(failed), /The video wasn't made .* so the frames download instead/);
});

test("a run whose machine switched off before it finished has failed", async () => {
  const w = world();
  const { projectId, runId } = await w.projects.init();
  await w.storage.write(`projects/${projectId}/runs/${runId}/status`, "running");
  w.machines.machines = [];
  assert.equal((await w.projects.follow(projectId)).done, false, "a machine missing just after launch may not be listed yet");
  w.clock.time += 10 * 60_000;
  const failed = await w.projects.follow(projectId);
  assert.equal(failed.done, true);
  assert.match(failed.failure ?? "", /switched itself off/);
});

test("a status written just before the machine went is seen, because the machines are listed first", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.exec(projectId, "import bpy\n");
  w.clock.time += 10 * 60_000;
  const list = w.machines.list.bind(w.machines);
  w.machines.list = async (jobId?: string) => {
    const listed = await list(jobId);
    // The machine saves the scene, writes "done" and switches off between rendr's requests.
    await finish(w, projectId, runId);
    w.machines.machines = [];
    return listed.filter(() => false);
  };
  const done = await w.projects.follow(projectId);
  assert.equal(done.ok, true, done.failure);
});

test("of two steps started at once, one is refused", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const results = await Promise.allSettled([w.projects.exec(projectId, "print('a')\n"), w.projects.exec(projectId, "print('b')\n")]);
  const refused = results.filter((result) => result.status === "rejected");
  assert.equal(refused.length, 1);
  assert.equal(((refused[0] as PromiseRejectedResult).reason as CloudError).code, "busy");
});

test("while rendr is still starting a run's machine, the run is going, not 'never started'", async () => {
  const w = world();
  const projectId = await readyProject(w);
  w.machines.machines = [];
  const launch = w.machines.launch.bind(w.machines);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  w.machines.launch = async (spec) => {
    await held;
    return launch(spec);
  };
  w.storage.files.delete(`projects/${projectId}/machine/render-blender.py`);
  const exec = w.projects.exec(projectId, "import bpy\n");
  // Until rendr has recorded the run and is starting its machine.
  for (let tick = 0; tick < 50 && !w.storage.files.has(`projects/${projectId}/machine/render-blender.py`); tick++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await w.projects.follow(projectId)).done, false);
  await assert.rejects(w.projects.preview(projectId), (error: CloudError) => error.code === "busy" && /rendr project cancel/.test(error.message));
  release();
  await exec;
});

test("a step whose machine can't start is recorded as failed, so the project is free again", async () => {
  const w = world();
  const projectId = await readyProject(w);
  w.machines.machines = [];
  w.machines.free = 0;
  await assert.rejects(w.projects.exec(projectId, "import bpy\n"), (error: CloudError) => error.code === "no-capacity");
  const failed = await w.projects.follow(projectId);
  assert.equal(failed.done, true);
  assert.match(failed.failure ?? "", /machine didn't start/);
  w.machines.free = Infinity;
  await w.projects.exec(projectId, "import bpy\n");
});

test("cancel asks the machine to stop the run and leaves it on", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.render(projectId);
  // The machine sees the request and stops Blender.
  const read = w.storage.read.bind(w.storage);
  w.storage.read = async (key: string) => {
    if (w.storage.files.has(`projects/${projectId}/runs/${runId}/cancel`) && key.endsWith(`${runId}/status`)) await finish(w, projectId, runId, "failed cancelled");
    return read(key);
  };
  const cancel = await w.projects.cancel(projectId);
  assert.deepEqual([cancel.runId, cancel.alreadyDone, cancel.machines], [runId, false, []]);
  assert.equal(w.machines.machines.length, 1, "the machine stays on for the next step");
  assert.match(formatProjectCancel(cancel), /is cancelled, and the project is free/);
  assert.equal((await w.projects.follow(projectId)).failure, "cancelled");
  assert.equal((await w.projects.cancel(projectId)).alreadyDone, true);
});

test("a run that doesn't stop when asked is cancelled by deleting its machine", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.exec(projectId, "while True: pass\n");
  const cancel = await w.projects.cancel(projectId);
  assert.deepEqual(cancel.machines, ["i-job-1"]);
  assert.deepEqual(w.machines.machines, []);
  assert.ok(w.alarm.removed.includes("i-job-1"));
  assert.equal(await w.storage.read(`projects/${projectId}/runs/${runId}/status`), "failed cancelled");
  assert.match(formatProjectCancel(cancel), /didn't stop when asked/);
  await w.projects.exec(projectId, "import bpy\n");
  assert.equal(w.machines.launched.length, 2);
});

test("stop switches the machine off now, cancels a run still going, and keeps the scene", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.preview(projectId);
  const stop = await w.projects.stop(projectId);
  assert.deepEqual(stop, { projectId, machines: ["i-job-1"], cancelledRun: runId });
  assert.deepEqual(w.machines.machines, []);
  assert.ok(w.alarm.removed.includes("i-job-1"));
  assert.match(formatProjectStop(stop), /Switched off project .* The scene is kept/);
  assert.equal(await w.storage.read(`projects/${projectId}/scene.blend`), "BLENDER");
  assert.match(formatProjectStop(await w.projects.stop(projectId)), /was already off/);
  const done = await w.projects.follow(projectId);
  assert.doesNotMatch(formatProjectRun(done), /GPU machine is on/);
});

test("a project whose init failed says how to make its scene, and init makes it again", async () => {
  const w = world();
  const { projectId, runId } = await w.projects.init();
  await finish(w, projectId, runId, "failed Blender stopped with code 1 during init");
  await assert.rejects(
    w.projects.exec(projectId, "import bpy\n"),
    (error: CloudError) => error.code === "scene-not-ready" && error.message.includes(`rendr project init ${projectId} --yes`) && /Blender stopped/.test(error.message),
  );
  const again = await w.projects.init(undefined, () => {}, projectId);
  assert.equal(again.projectId, projectId);
  assert.equal(runRecord(w, projectId, again.runId).action, "init");
  await w.storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await finish(w, projectId, again.runId);
  await assert.rejects(w.projects.init(undefined, () => {}, projectId), (error: CloudError) => error.code === "invalid" && /already has a scene/.test(error.message));
});

test("when init's machine can't start, the error names the project to make the scene of", async () => {
  const w = world();
  w.machines.free = 0;
  await assert.rejects(w.projects.init(), (error: CloudError) => error.code === "no-capacity" && /rendr project init p-\S+ --yes/.test(error.message));
});

test("a preview that can't be saved locally says so, and a missing one is a failed run", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const { runId } = await w.projects.preview(projectId);
  await finish(w, projectId, runId);
  await w.storage.write(`projects/${projectId}/runs/${runId}/preview.png`, "PNG");
  const blocked = join(folder(), "file");
  writeFileSync(blocked, "");
  await assert.rejects(w.projects.follow(projectId, { out: join(blocked, "frame.png") }), (error: CloudError) => error.code === "download-failed" && /no need to run the step again/.test(error.message));
  w.storage.files.delete(`projects/${projectId}/runs/${runId}/preview.png`);
  const missing = await w.projects.follow(projectId, { out: join(folder(), "frame.png") });
  assert.equal(missing.failure, "the preview is missing from storage");
});

test("project and run records that name something else are refused, so their ids never become local paths", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const key = `projects/${projectId}/project.json`;
  const record = JSON.parse((await w.storage.read(key))!);
  await w.storage.write(key, JSON.stringify({ ...record, id: "../../Library/LaunchAgents" }));
  await assert.rejects(w.projects.follow(projectId), (error: CloudError) => error.code === "no-such-project");
  await w.storage.write(key, JSON.stringify(record));
  const runKey = `projects/${projectId}/runs/${record.latestRun}/run.json`;
  const run = JSON.parse((await w.storage.read(runKey))!);
  await w.storage.write(runKey, JSON.stringify({ ...run, id: "../evil" }));
  await assert.rejects(w.projects.follow(projectId), (error: CloudError) => error.code === "no-such-project");
});

test("bad scripts, frames and ids are refused before anything is recorded", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const files = w.storage.files.size;
  await assert.rejects(w.projects.exec(projectId, "   "), (error: CloudError) => error.code === "invalid");
  await assert.rejects(w.projects.preview(projectId, 1.5), (error: CloudError) => error.code === "invalid");
  await assert.rejects(w.projects.render(projectId, { start: 10, end: 2 }), (error: CloudError) => error.code === "invalid");
  await assert.rejects(w.projects.follow("nope"), (error: CloudError) => error.code === "no-such-project");
  assert.equal(w.storage.files.size, files);
});

test("follow, exec and pull don't download the scene just to see that it exists", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const reads: string[] = [];
  const read = w.storage.read.bind(w.storage);
  w.storage.read = async (key: string) => {
    reads.push(key);
    return read(key);
  };
  await w.projects.follow(projectId);
  await w.projects.exec(projectId, "import bpy\n");
  await w.projects.pull(projectId, join(folder(), "scene.blend"));
  assert.equal(reads.some((key) => key.endsWith("scene.blend")), false);
});

test("init refuses without a ready image, and a failed alarm leaves no machine running", async () => {
  const w = world();
  w.images.images = [];
  await assert.rejects(w.projects.init(), (error: CloudError) => error.code === "not-set-up");
  assert.equal(w.machines.launched.length, 0);
  w.images.images = [READY];
  w.alarm.fail = true;
  await assert.rejects(w.projects.init(), /not allowed to create alarms/);
  assert.deepEqual(w.machines.machines, []);
  assert.deepEqual(w.machines.removed, ["i-job-1"]);
});

test("a wait ends when it says, not a poll later", async () => {
  const w = world();
  const { projectId } = await w.projects.init();
  const started = w.clock.now();
  const run = await w.projects.follow(projectId, { waitMs: 2_500 });
  assert.equal(run.done, false);
  assert.equal(w.clock.now() - started, 2_500);
});
