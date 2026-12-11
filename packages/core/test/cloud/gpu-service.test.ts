import assert from "node:assert/strict";
import { test } from "node:test";

import { IMAGE_VERSION, CloudError, GpuService, type GpuImage } from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeNetwork, FakeRenderMachines, FakeSetupMachines } from "./fakes.ts";

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready", version: IMAGE_VERSION };

function world(image: GpuImage | null = READY) {
  const clock = new FakeClock();
  const machines = new FakeRenderMachines(clock);
  const images = new FakeImages();
  if (image) images.images = [image];
  const network = new FakeNetwork();
  network.firewall = "sg-1";
  const alarm = new FakeAlarm();
  const setupMachines = new FakeSetupMachines();
  const service = new GpuService(
    { machines, images, network, alarm, setupMachines },
    { machineType: "g7e.2xlarge", idleStopMinutes: 15, pollMs: 1000, clock },
  );
  return { clock, machines, images, network, alarm, setupMachines, service };
}

test("status tells apart no image, setup under way, and off", async () => {
  assert.equal((await world(null).service.status()).state, "not-set-up");
  assert.equal((await world({ ...READY, state: "pending" }).service.status()).state, "setting-up");

  const settingUp = world(null);
  settingUp.setupMachines.machine = { id: "i-setup", type: "g7e.2xlarge", state: "running", setup: "in-progress" };
  assert.equal((await settingUp.service.status()).state, "setting-up");

  const off = await world().service.status();
  assert.equal(off.state, "off");
  assert.equal(off.usdPerHour, 5.05);
});

test("start makes a machine from the image, with an alarm that deletes it, and waits until it runs", async () => {
  const { alarm, machines, service } = world();
  const status = await service.start();
  assert.deepEqual(machines.launched, [{ machineType: "g7e.2xlarge", imageId: "ami-gpu", subnetId: "subnet-a", firewallId: "sg-1" }]);
  assert.deepEqual(alarm.ensured, [["i-gpu-1", 30, "remove"]]);
  assert.equal(alarm.pruned, 1);
  assert.equal(status.state, "running");
  assert.equal(status.machineId, "i-gpu-1");
  assert.ok(status.costSoFarUsd !== undefined && status.costSoFarUsd < 0.01);
});

test("start reports 'starting' when the wait runs out", async () => {
  const { machines, service } = world();
  machines.settleAfter = 100;
  assert.equal((await service.start({ waitMs: 3000 })).state, "starting");
});

test("start tries the next zone when one has no free machines", async () => {
  const { machines, service } = world();
  machines.full.add("subnet-a");
  await service.start();
  assert.equal(machines.launched[0]?.subnetId, "subnet-b");
});

test("start says when no zone has free machines", async () => {
  const { machines, service } = world();
  machines.full = new Set(["subnet-a", "subnet-b"]);
  await assert.rejects(service.start(), (error: CloudError) => error.code === "no-capacity" && /Other GPUs rendr can use here:\n  g6e\.xlarge/.test(error.message));
});

test("start leaves a running machine alone", async () => {
  const { clock, machines, service } = world();
  machines.machines = [{ id: "i-gpu-0", type: "g7e.2xlarge", state: "running", startedAt: new Date(clock.now()) }];
  await service.start();
  assert.deepEqual(machines.launched, []);
});

test("start refuses without a ready image", async () => {
  await assert.rejects(world(null).service.start(), (error: CloudError) => error.code === "not-set-up");
  await assert.rejects(world({ ...READY, state: "pending" }).service.start(), (error: CloudError) => error.code === "setup-incomplete");
});

test("while a new image is being made, machines keep starting from the ready one before it", async () => {
  const { images, machines, service } = world();
  images.images = [{ id: "ami-new", name: "rendr-gpu-2", state: "pending", version: IMAGE_VERSION }, READY];
  images.readyAfter = Infinity;
  assert.equal((await service.status()).state, "off");
  await service.start({ waitMs: 0 });
  assert.equal(machines.launched[0]!.imageId, "ami-gpu");
});

test("start deletes the machine again if its backstop alarm can't be set", async () => {
  const { alarm, machines, service } = world();
  alarm.fail = true;
  await assert.rejects(service.start(), /alarms/);
  assert.deepEqual(machines.calls, ["remove i-gpu-1"]);
});

test("stop deletes the machine and its alarm", async () => {
  const { alarm, machines, service } = world();
  await service.start();
  assert.equal((await service.stop()).state, "stopping");
  assert.deepEqual(machines.calls, ["remove i-gpu-1"]);
  assert.deepEqual(alarm.removed, ["i-gpu-1"]);
  assert.equal((await service.stop({ waitMs: 10_000 })).state, "off");
});

test("stop is fine when nothing is on", async () => {
  const { machines, service } = world();
  assert.equal((await service.stop()).state, "off");
  assert.deepEqual(machines.calls, []);
});

test("cost so far is the hourly price times time switched on", async () => {
  const { clock, machines, service } = world();
  machines.machines = [{ id: "i-gpu-0", type: "g7e.2xlarge", state: "running", startedAt: new Date(clock.now() - 30 * 60_000) }];
  const status = await service.status();
  assert.equal(status.costSoFarUsd?.toFixed(4), (5.05 / 2).toFixed(4));
});
