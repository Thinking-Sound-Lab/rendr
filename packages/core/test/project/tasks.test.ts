import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { CloudError, formatGpuTask, formatGpuTaskPlan, GPU_TASK_PROGRAMS, GpuTasks, type GpuImage } from "@rendr/core";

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
  const tasks = new GpuTasks(
    { machines, images, network, storage, alarm },
    { machineType: "g7e.2xlarge", idleStopMinutes: 15, pollMs: 1000, clock },
  );
  return { clock, machines, images, storage, alarm, tasks };
}

test("a model plan names the missing runner and starts nothing", () => {
  const { machines, tasks } = world();
  const plan = tasks.planModel({ model: "org/model", prompt: "a red cube" });
  assert.equal(plan.program, GPU_TASK_PROGRAMS.model);
  assert.equal(plan.machineType, "g7e.2xlarge");
  assert.match(formatGpuTaskPlan(plan), /does not include \/opt\/rendr\/model-runner yet/);
  assert.match(formatGpuTaskPlan(plan), /Nothing has been started/);
  assert.equal(machines.launched.length, 0);
});

test("a model job is recorded on the GPU image, and the machine would shut itself down", async () => {
  const { alarm, machines, storage, tasks } = world();
  const id = await tasks.startModel({ model: "org/model", prompt: "a red cube" });

  assert.match(id, /^t-20261118-100000-[0-9a-f]{4}$/);
  const record = JSON.parse((await storage.read(`jobs/tasks/${id}/task.json`))!);
  assert.deepEqual(
    { kind: record.kind, model: record.model, prompt: record.prompt, machineType: record.machineType, imageId: record.imageId, machineId: record.machineId },
    { kind: "model", model: "org/model", prompt: "a red cube", machineType: "g7e.2xlarge", imageId: "ami-gpu", machineId: "i-job-1" },
  );
  const script = machines.launched[0]!.startupScript;
  assert.match(script, new RegExp(`^TASK_URL="https://rendr-1-us-east-1\\.s3\\.us-east-1\\.amazonaws\\.com/jobs/tasks/${id}"$`, "m"));
  assert.match(script, /^KIND="model"$/m);
  assert.match(script, /\/opt\/rendr\/model-runner/);
  assert.match(script, /shutdown -h now\n?$/);
  assert.deepEqual(alarm.ensured, [["i-job-1", 30, "remove"]]);

  // What the machine writes when the runner is missing, then it shuts down.
  await storage.write(`jobs/tasks/${id}/status`, "failed the GPU image has no model runner yet (PyTorch and a model runner are not installed)");
  machines.machines = [];
  const done = await tasks.follow(id);
  assert.equal(done.done, true);
  assert.equal(done.ok, false);
  assert.match(done.failure ?? "", /no model runner yet/);
  assert.match(formatGpuTask(done), /no model runner yet/);
  assert.deepEqual(alarm.removed, ["i-job-1"]);
});

test("a machine that shuts down without a status is reported as switched off", async () => {
  const { clock, machines, tasks } = world();
  const id = await tasks.startModel({ model: "org/model", prompt: "hi" });
  machines.machines = [];
  clock.time += 10 * 60_000;
  const done = await tasks.follow(id);
  assert.equal(done.ok, false);
  assert.match(done.failure ?? "", /switched itself off/);
});

test("a LoRA job records the dataset and would shut the GPU machine down", async () => {
  const { machines, storage, tasks } = world();
  const folder = mkdtempSync(join(tmpdir(), "rendr-lora-"));
  writeFileSync(join(folder, "a.png"), "png");
  const plan = tasks.planLora({ name: "style", data: folder });
  assert.match(formatGpuTaskPlan(plan), /lora-train/);
  assert.equal(machines.launched.length, 0);

  const id = await tasks.startLora({ name: "style", data: folder });
  const record = JSON.parse((await storage.read(`jobs/tasks/${id}/task.json`))!);
  assert.equal(record.kind, "lora");
  assert.equal(record.name, "style");
  assert.equal(record.data, folder);
  assert.match(machines.launched[0]!.startupScript, /^KIND="lora"$/m);
  assert.match(machines.launched[0]!.startupScript, /shutdown -h now\n?$/);
  assert.equal(machines.launched[0]!.machineType, "g7e.2xlarge");

  const remote = await tasks.startLora({ name: "style", data: "https://example.com/set.zip" });
  assert.equal(JSON.parse((await storage.read(`jobs/tasks/${remote}/task.json`))!).data, "https://example.com/set.zip");
});

test("a missing dataset, a missing image, and a failed alarm start no lasting machine", async () => {
  const { alarm, images, machines, tasks } = world();
  await assert.rejects(async () => tasks.planLora({ name: "style", data: "/no/such/dataset" }), (error: CloudError) => error.code === "invalid");
  assert.equal(machines.launched.length, 0);

  images.images = [];
  await assert.rejects(tasks.startModel({ model: "org/model", prompt: "hi" }), (error: CloudError) => error.code === "not-set-up");

  images.images = [READY];
  alarm.fail = true;
  await assert.rejects(tasks.startModel({ model: "org/model", prompt: "hi" }), /not allowed to create alarms/);
  assert.deepEqual(machines.machines, []);
  assert.deepEqual(machines.removed, ["i-job-1"]);
  await assert.rejects(tasks.follow("nope"), (error: CloudError) => error.code === "no-such-job");
});
