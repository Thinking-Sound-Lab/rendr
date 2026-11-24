import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { CloudError, CloudProjects, formatProjectPlan, formatProjectRun, SCENE_MACHINE, type GpuImage } from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeJobMachines, FakeNetwork, FakeStorage } from "../cloud/fakes.ts";

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready" };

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
    { idleStopMinutes: 15, pollMs: 1000, clock },
  );
  return { clock, machines, images, storage, alarm, projects };
}

test("plan describes the CPU machine and starts nothing", () => {
  const { machines, projects } = world();
  const plan = projects.plan("init");
  assert.equal(plan.machineType, SCENE_MACHINE.instanceType);
  assert.equal(plan.usdPerHour, SCENE_MACHINE.onDemandUsdPerHour);
  assert.match(formatProjectPlan(plan), /Nothing has been started/);
  assert.match(formatProjectPlan(projects.plan("preview")), /Cycles on the CPU, at most 32 samples/);
  assert.equal(machines.launched.length, 0);
});

test("init records the project and starts a CPU machine that shuts itself down", async () => {
  const { alarm, machines, projects, storage } = world();
  const { projectId, runId } = await projects.init("Shot");

  assert.match(projectId, /^p-20261118-100000-[0-9a-f]{4}$/);
  assert.match(runId, /^r-20261118-100000-[0-9a-f]{4}$/);
  const project = JSON.parse((await storage.read(`projects/${projectId}/project.json`))!);
  assert.equal(project.name, "Shot");
  assert.equal(project.scene, "scene.blend");
  assert.equal(project.latestRun, runId);
  assert.equal(machines.launched.length, 1);
  assert.equal(machines.launched[0]!.machineType, "t3.large");
  assert.equal(machines.launched[0]!.imageId, "ami-gpu");
  assert.equal(machines.launched[0]!.jobId, runId);
  const script = machines.launched[0]!.startupScript;
  assert.match(script, new RegExp(`^PROJECT_URL="https://rendr-1-us-east-1\\.s3\\.us-east-1\\.amazonaws\\.com/projects/${projectId}"$`, "m"));
  assert.match(script, /^ACTION="init"$/m);
  assert.match(script, /shutdown -h now\n?$/);
  assert.deepEqual(alarm.ensured, [["i-job-1", 30, "remove"]]);

  const early = await projects.follow(projectId);
  assert.equal(early.done, false);
  assert.equal(early.sceneReady, false);
  assert.match(formatProjectRun(early), new RegExp(`projects/${projectId}/scene\\.blend \\(not saved yet\\)`));
});

test("follow reads the scene and Blender's output once the machine has saved them", async () => {
  const { machines, projects, storage } = world();
  const { projectId, runId } = await projects.init();
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await storage.write(`projects/${projectId}/runs/${runId}/status`, "done");
  await storage.write(`projects/${projectId}/runs/${runId}/stdout`, "saved\n");
  machines.machines = [];

  const done = await projects.follow(projectId);
  assert.equal(done.ok, true);
  assert.equal(done.sceneReady, true);
  assert.equal(done.stdout, "saved\n");
  assert.match(formatProjectRun(done), /is ready/);

  const folder = mkdtempSync(join(tmpdir(), "rendr-project-"));
  const file = join(folder, "scene.blend");
  await projects.pull(projectId, file);
  assert.equal(readFileSync(file, "utf8"), "BLENDER");
});

test("exec uploads the script, and a finished run replaced the scene", async () => {
  const { alarm, machines, projects, storage } = world();
  const { projectId, runId } = await projects.init("Shot");
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER-old");
  await storage.write(`projects/${projectId}/runs/${runId}/status`, "done");
  machines.machines = [];

  const script = "import bpy\nprint('cube')\n";
  const exec = await projects.exec(projectId, script);
  assert.equal(await storage.read(`projects/${projectId}/runs/${exec.runId}/script.py`), script);
  assert.match(machines.launched.at(-1)!.startupScript, /^ACTION="exec"$/m);
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER-new");
  await storage.write(`projects/${projectId}/runs/${exec.runId}/status`, "done");
  await storage.write(`projects/${projectId}/runs/${exec.runId}/stdout`, "cube\n");
  machines.machines = [];

  const done = await projects.follow(projectId);
  assert.equal(done.action, "exec");
  assert.equal(done.ok, true);
  assert.equal(done.stdout, "cube\n");
  assert.match(formatProjectRun(done), /cube/);
  assert.equal(await storage.read(`projects/${projectId}/scene.blend`), "BLENDER-new");
  assert.deepEqual(alarm.removed, ["i-job-1", "i-job-2"]);
});

test("preview downloads the frame the machine rendered", async () => {
  const { machines, projects, storage } = world();
  const { projectId, runId } = await projects.init();
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await storage.write(`projects/${projectId}/runs/${runId}/status`, "done");
  machines.machines = [];
  const preview = await projects.preview(projectId, 4);
  assert.match(machines.launched.at(-1)!.startupScript, /^ACTION="preview"$/m);
  assert.match(machines.launched.at(-1)!.startupScript, /^FRAME="4"$/m);

  const folder = mkdtempSync(join(tmpdir(), "rendr-preview-"));
  const image = join(folder, "frame.png");
  await storage.write(`projects/${projectId}/runs/${preview.runId}/status`, "done");
  await storage.write(`projects/${projectId}/runs/${preview.runId}/preview.png`, "PNG");
  machines.machines = [];
  const done = await projects.follow(projectId, { outFile: image });
  assert.equal(done.ok, true);
  assert.equal(done.image, image);
  assert.equal(readFileSync(image, "utf8"), "PNG");
  assert.match(formatProjectRun(done), /preview saved to/);
});

test("a machine that switches off before it finishes is a failed run", async () => {
  const { alarm, clock, machines, projects, storage } = world();
  const { projectId, runId } = await projects.init();
  await storage.write(`projects/${projectId}/runs/${runId}/status`, "running");
  machines.machines = [];
  assert.equal((await projects.follow(projectId)).done, false, "a machine missing just after launch may not be listed yet");
  clock.time += 10 * 60_000;
  const failed = await projects.follow(projectId);
  assert.equal(failed.done, true);
  assert.equal(failed.ok, false);
  assert.match(failed.failure ?? "", /switched itself off/);
  assert.deepEqual(alarm.removed, ["i-job-1"]);
});

test("exec and preview wait until the scene exists, and a bad script is refused", async () => {
  const { machines, projects, storage } = world();
  const { projectId, runId } = await projects.init();
  await storage.write(`projects/${projectId}/runs/${runId}/status`, "done");
  machines.machines = [];
  await assert.rejects(projects.exec(projectId, "import bpy\n"), (error: CloudError) => error.code === "scene-not-ready");
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await assert.rejects(projects.exec(projectId, "   "), (error: CloudError) => error.code === "invalid");
  await assert.rejects(projects.preview(projectId, 1.5), (error: CloudError) => error.code === "invalid");
  await assert.rejects(projects.follow("nope"), (error: CloudError) => error.code === "no-such-project");
});

test("a second exec or preview is refused while the latest run is still going", async () => {
  const { machines, projects, storage } = world();
  const { projectId, runId } = await projects.init();
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  const launched = machines.launched.length;
  await assert.rejects(projects.exec(projectId, "import bpy\n"), (error: CloudError) => error.code === "busy" && error.message.includes(runId));
  await assert.rejects(projects.preview(projectId), (error: CloudError) => error.code === "busy" && error.message.includes(runId));
  assert.equal(machines.launched.length, launched);
});

test("follow, exec and pull do not download the scene just to see that it exists", async () => {
  const { machines, projects, storage } = world();
  const { projectId, runId } = await projects.init();
  await storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await storage.write(`projects/${projectId}/runs/${runId}/status`, "done");
  machines.machines = [];
  const reads: string[] = [];
  const read = storage.read.bind(storage);
  storage.read = async (key: string) => {
    reads.push(key);
    return read(key);
  };
  await projects.follow(projectId);
  await projects.exec(projectId, "import bpy\n");
  const folder = mkdtempSync(join(tmpdir(), "rendr-project-"));
  await projects.pull(projectId, join(folder, "scene.blend"));
  assert.equal(reads.some((key) => key.endsWith("scene.blend")), false);
});

test("init refuses without a ready image, and a failed alarm leaves no machine running", async () => {
  const { alarm, images, machines, projects } = world();
  images.images = [];
  await assert.rejects(projects.init(), (error: CloudError) => error.code === "not-set-up");
  assert.equal(machines.launched.length, 0);

  images.images = [READY];
  alarm.fail = true;
  await assert.rejects(projects.init(), /not allowed to create alarms/);
  assert.deepEqual(machines.machines, []);
  assert.deepEqual(machines.removed, ["i-job-1"]);
});
