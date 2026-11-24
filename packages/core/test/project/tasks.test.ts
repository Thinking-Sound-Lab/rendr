import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { CloudError, formatGpuTask, formatGpuTaskPlan, GPU_TASK_PROGRAMS, LORA_BASE_MODEL, LORA_TRAIN_STEPS, GpuTasks, type GpuImage } from "@rendr/core";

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

test("a model plan names the runner and starts nothing", () => {
  const { machines, storage, tasks } = world();
  const plan = tasks.planModel({ model: "org/model", prompt: "a red cube" });
  assert.equal(plan.program, GPU_TASK_PROGRAMS.model);
  assert.equal(plan.machineType, "g7e.2xlarge");
  assert.match(formatGpuTaskPlan(plan), /includes \/opt\/rendr\/model-runner/);
  assert.match(formatGpuTaskPlan(plan), /output\.png/);
  assert.match(formatGpuTaskPlan(plan), /shuts itself down/);
  assert.match(formatGpuTaskPlan(plan), /Nothing has been started/);
  assert.equal(machines.launched.length, 0);
  assert.equal(storage.files.size, 0);
});

test("a model job is recorded on the GPU image, and a finished run keeps the image", async () => {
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
  assert.match(script, /record\["model"\]/);
  assert.match(script, /record\["prompt"\]/);
  assert.match(script, /shutdown -h now\n?$/);
  assert.deepEqual(alarm.ensured, [["i-job-1", 30, "remove"]]);

  // The machine said it was done but never wrote the picture.
  await storage.write(`jobs/tasks/${id}/status`, "done");
  const missing = await tasks.follow(id);
  assert.equal(missing.ok, false);
  assert.match(missing.failure ?? "", /image is missing/);

  // What the runner writes, then the machine shuts down.
  await storage.write(`jobs/tasks/${id}/output.png`, "png");
  machines.machines = [];
  const done = await tasks.follow(id);
  assert.equal(done.done, true);
  assert.equal(done.ok, true);
  assert.deepEqual(done.outputs, [`jobs/tasks/${id}/output.png`]);
  assert.match(formatGpuTask(done), /output\.png/);
  assert.deepEqual(alarm.removed, ["i-job-1", "i-job-1"]);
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

test("a LoRA job uploads the dataset, and a finished run keeps the weights", async () => {
  const { machines, storage, tasks } = world();
  const folder = mkdtempSync(join(tmpdir(), "rendr-lora-"));
  writeFileSync(join(folder, "a.png"), "png");
  writeFileSync(join(folder, "a.txt"), "red cube style");
  const plan = tasks.planLora({ name: "style", data: folder });
  assert.match(formatGpuTaskPlan(plan), /lora-train/);
  assert.match(formatGpuTaskPlan(plan), new RegExp(LORA_BASE_MODEL.replaceAll("/", "\\/")));
  assert.match(formatGpuTaskPlan(plan), /shuts itself down/);
  assert.match(formatGpuTaskPlan(plan), /Nothing has been started/);
  assert.equal(machines.launched.length, 0);
  assert.equal(storage.files.size, 0);

  const id = await tasks.startLora({ name: "style", data: folder });
  const record = JSON.parse((await storage.read(`jobs/tasks/${id}/task.json`))!);
  assert.equal(record.kind, "lora");
  assert.equal(record.name, "style");
  assert.equal(record.data, folder);
  assert.equal(record.base, LORA_BASE_MODEL);
  assert.equal(record.steps, LORA_TRAIN_STEPS);
  assert.deepEqual(record.datasetFiles, ["dataset/a.png", "dataset/a.txt"]);
  assert.equal(await storage.read(`jobs/tasks/${id}/dataset/a.png`), "png");
  assert.equal(await storage.read(`jobs/tasks/${id}/dataset/a.txt`), "red cube style");
  assert.match(machines.launched[0]!.startupScript, /^KIND="lora"$/m);
  assert.match(machines.launched[0]!.startupScript, /shutdown -h now\n?$/);
  assert.equal(machines.launched[0]!.machineType, "g7e.2xlarge");

  await storage.write(`jobs/tasks/${id}/status`, "done");
  await storage.write(`jobs/tasks/${id}/weights/adapter_config.json`, "{}");
  await storage.write(`jobs/tasks/${id}/weights/adapter_model.safetensors`, "weights");
  const done = await tasks.follow(id);
  assert.equal(done.ok, true);
  assert.deepEqual(done.outputs, [`jobs/tasks/${id}/weights/adapter_config.json`, `jobs/tasks/${id}/weights/adapter_model.safetensors`]);
  assert.match(formatGpuTask(done), /weights\//);

  const remote = await tasks.startLora({ name: "style", data: "https://example.com/set.zip" });
  const remoteRecord = JSON.parse((await storage.read(`jobs/tasks/${remote}/task.json`))!);
  assert.equal(remoteRecord.data, "https://example.com/set.zip");
  assert.equal(remoteRecord.datasetFiles, undefined);
  assert.equal((await storage.list(`jobs/tasks/${remote}/dataset/`)).length, 0);
});

test("a missing dataset, a dataset with no images, a missing image, and a failed alarm start no lasting machine", async () => {
  const { alarm, images, machines, tasks } = world();
  await assert.rejects(async () => tasks.planLora({ name: "style", data: "/no/such/dataset" }), (error: CloudError) => error.code === "invalid");
  const empty = mkdtempSync(join(tmpdir(), "rendr-lora-empty-"));
  writeFileSync(join(empty, "notes.txt"), "no pictures");
  await assert.rejects(async () => tasks.planLora({ name: "style", data: empty }), /needs images/);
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
