import assert from "node:assert/strict";
import { test } from "node:test";

import { CloudError, GpuSetup, IMAGE_VERSION } from "@rendr/core";

import { FakeAlarm, FakeBaseImages, FakeClock, FakeImages, FakeNetwork, FakeRenderMachines, FakeSetupMachines, PLACEMENTS } from "./fakes.ts";

const SUCCESS_LOG = [
  "[   12.3] cloud-init[812]: rendr-setup: GPU: NVIDIA RTX PRO 6000, 595.91.07",
  "rendr-setup: Downloading Blender 5.2.2",
  "RENDR_CHECK cycles=ok",
  "RENDR_CHECK eevee=failed",
  "RENDR_SETUP_OK blender=5.2.2",
].join("\n");

function world() {
  const clock = new FakeClock();
  const machines = new FakeRenderMachines(clock);
  const setupMachines = new FakeSetupMachines();
  const images = new FakeImages();
  const network = new FakeNetwork();
  const alarm = new FakeAlarm();
  const setup = new GpuSetup(
    { setupMachines, images, machines, network, baseImages: new FakeBaseImages(), alarm },
    { machineType: "g7e.2xlarge", blenderVersion: "5.2.2", idleStopMinutes: 15, maxRunHours: 6, diskGb: 75, clock, pollMs: 1000 },
  );
  return { clock, machines, setupMachines, images, network, alarm, setup };
}

test("plan reads what setup would create and dry-runs the launch", async () => {
  const { images, network, setup, setupMachines } = world();
  const plan = await setup.plan();
  assert.deepEqual(plan.placement, PLACEMENTS[0]);
  assert.equal(plan.firewallId, undefined);
  assert.equal(plan.diskGb, 75);
  assert.equal(plan.imageUsdPerMonth, 3.75);
  assert.equal(plan.alarmMinutes, 30);
  assert.equal(setupMachines.checked.length, 1);
  assert.deepEqual(setupMachines.launched, []);
  assert.deepEqual(network.created, []);
  assert.deepEqual(images.captured, []);
});

test("setup starts its machine in another zone when the planned one has no free machines", async () => {
  const { setup, setupMachines } = world();
  setupMachines.fullSubnets.add(PLACEMENTS[0]!.subnetId);
  const plan = await setup.plan();
  const progress: string[] = [];
  await setup.create(plan, (message) => progress.push(message));
  assert.deepEqual(
    setupMachines.launched.map((spec) => spec.subnetId),
    [PLACEMENTS[1]!.subnetId],
  );
  assert.match(progress[0]!, /in us-east-1b/);

  const full = world();
  for (const placement of PLACEMENTS) full.setupMachines.fullSubnets.add(placement.subnetId);
  await assert.rejects(full.setup.create(await full.setup.plan()), (error: CloudError) => error.code === "no-capacity");
});

test("an image older than what machines rely on isn't \"set up\": setup asks for --update, and --update replaces it", async () => {
  const { images, setup } = world();
  images.images = [{ id: "ami-old", name: "old", state: "ready", version: IMAGE_VERSION - 1 }];
  await assert.rejects(setup.plan(), (error: CloudError) => error.code === "image-outdated" && /--update/.test(error.message));
  assert.equal((await setup.plan({ update: true })).replaces, "ami-old");
});

test("plan refuses when the image exists or setup is under way", async () => {
  const done = world();
  done.images.images = [{ id: "ami-old", name: "old", state: "ready", version: IMAGE_VERSION }];
  await assert.rejects(done.setup.plan(), (error: CloudError) => error.code === "already-set-up");

  const going = world();
  going.setupMachines.machine = { id: "i-setup", type: "g7e.2xlarge", state: "running", setup: "in-progress" };
  await assert.rejects(going.setup.plan(), (error: CloudError) => error.code === "busy");
});

test("an update makes a new image beside the ready one, and deletes the old one only once the new one is ready", async () => {
  const { images, setup, setupMachines } = world();
  images.images = [{ id: "ami-old", name: "old", state: "ready", version: IMAGE_VERSION }];
  setupMachines.bootLogs = [SUCCESS_LOG];
  images.readyAfter = 100;
  const plan = await setup.plan({ update: true });
  assert.equal(plan.replaces, "ami-old");
  await setup.create(plan);
  const saving = await setup.follow(() => {}, { waitMs: 0 });
  assert.equal(saving.done, false);
  assert.equal(saving.imageId, "ami-new", "the machine's own image, not the old one that's newest-ready");
  assert.deepEqual(images.removed, [], "customers' machines still start from the old one");
  images.readyAfter = 0;
  const done = await setup.follow(() => {}, { waitMs: 10_000 });
  assert.equal(done.ok, true);
  assert.deepEqual(images.removed, ["ami-old"]);
  assert.deepEqual(images.images.map((image) => image.id), ["ami-new"]);
});

test("run sets a machine up, saves its disk as the image, then deletes the machine", async () => {
  const { alarm, images, network, setup, setupMachines } = world();
  setupMachines.bootLogs = ["rendr-setup: GPU: NVIDIA RTX PRO 6000, 595.91.07", SUCCESS_LOG];
  const progress: string[] = [];

  const result = await setup.run(await setup.plan(), (message) => progress.push(message));

  assert.deepEqual(network.created, ["vpc-1"]);
  assert.equal(setupMachines.launched[0]?.firewallId, "sg-new");
  assert.match(setupMachines.launched[0]?.firstBootScript ?? "", /BLENDER_VERSION="5\.2\.2"/);
  assert.deepEqual(alarm.ensured, [["i-setup", 30, "stop"]]);
  assert.deepEqual(setupMachines.marks, ["ok"]);
  assert.deepEqual(images.captured, [["i-setup", "rendr-gpu-blender-5.2.2-i-setup"]]);
  assert.deepEqual(setupMachines.removed, ["i-setup"]);
  assert.deepEqual(alarm.removed, ["i-setup"]);
  assert.equal(result.ok, true);
  assert.equal(result.imageId, "ami-new");
  assert.deepEqual(result.checks, { cycles: "ok", eevee: "failed" });
  assert.deepEqual(progress.slice(1), ["GPU: NVIDIA RTX PRO 6000, 595.91.07", "Downloading Blender 5.2.2", "Saving the machine's disk as rendr's GPU image"]);
});

test("run deletes the machine, and saves no image, when first-boot setup fails", async () => {
  const { images, setup, setupMachines } = world();
  setupMachines.bootLogs = ["rendr-setup: Downloading Blender 5.2.2\nRENDR_SETUP_FAILED the Blender download didn't match its checksum"];
  const result = await setup.run(await setup.plan());
  assert.equal(result.ok, false);
  assert.equal(result.failure, "the Blender download didn't match its checksum");
  assert.deepEqual(setupMachines.marks, ["failed"]);
  assert.deepEqual(setupMachines.removed, ["i-setup"]);
  assert.deepEqual(images.captured, []);
});

test("run deletes the machine and gives up when setup hangs", async () => {
  const { setup, setupMachines } = world();
  setupMachines.hang = true;
  setupMachines.bootLogs = ["rendr-setup: Downloading Blender 5.2.2"];
  await assert.rejects(setup.run(await setup.plan()), (error: CloudError) => error.code === "timeout");
  assert.deepEqual(setupMachines.removed, ["i-setup"]);
});

test("run reports a failure when the cloud can't save the image", async () => {
  const { images, setup, setupMachines } = world();
  setupMachines.bootLogs = [SUCCESS_LOG];
  images.savesAs = "failed";
  const result = await setup.run(await setup.plan());
  assert.equal(result.ok, false);
  assert.deepEqual(images.removed, ["ami-new"]);
  assert.deepEqual(setupMachines.removed, ["i-setup"]);
});

test("create returns once the machine exists, and follow picks up from there", async () => {
  const { setup, setupMachines } = world();
  setupMachines.bootLogs = ["rendr-setup: Downloading Blender 5.2.2", SUCCESS_LOG];

  assert.equal(await setup.create(await setup.plan()), "i-setup");
  const early = await setup.follow(() => {}, { waitMs: 0 });
  assert.equal(early.done, false);
  assert.deepEqual(early.progress, ["Downloading Blender 5.2.2"]);
  assert.deepEqual(setupMachines.marks, []);

  const result = await setup.follow();
  assert.equal(result.ok, true);
  assert.equal(result.imageId, "ami-new");
});

test("follow carries on from any step: machine finished while nobody watched, then the image still saving", async () => {
  const { images, setup, setupMachines } = world();
  setupMachines.machine = { id: "i-old", type: "g7e.2xlarge", state: "stopped", setup: "in-progress" };
  setupMachines.bootLogs = [SUCCESS_LOG];
  images.readyAfter = 100;

  const saving = await setup.follow(() => {}, { waitMs: 0 });
  assert.equal(saving.done, false);
  assert.equal(saving.imageId, "ami-new");
  assert.deepEqual(setupMachines.marks, ["ok"]);

  images.readyAfter = 0;
  const result = await setup.follow(() => {}, { waitMs: 10_000 });
  assert.equal(result.ok, true);
  assert.deepEqual(images.captured.length, 1);
  assert.deepEqual(result.checks, { cycles: "ok", eevee: "failed" });
  assert.deepEqual(setupMachines.removed, ["i-old"]);
});

test("follow counts the time limit from when the machine was created", async () => {
  const { clock, setup, setupMachines } = world();
  setupMachines.machine = { id: "i-old", type: "g7e.2xlarge", state: "running", setup: "in-progress", startedAt: new Date(clock.now() - 50 * 60_000) };
  setupMachines.hang = true;
  setupMachines.bootLogs = ["rendr-setup: Downloading Blender 5.2.2"];
  await assert.rejects(setup.follow(() => {}, { waitMs: 0 }), (error: CloudError) => error.code === "timeout");
  assert.deepEqual(setupMachines.removed, ["i-old"]);
});

test("remove deletes GPU machines, the machine being set up, the image and their alarms", async () => {
  const { alarm, clock, images, machines, setup, setupMachines } = world();
  machines.machines = [{ id: "i-gpu-1", type: "g7e.2xlarge", state: "running", startedAt: new Date(clock.now()) }];
  setupMachines.machine = { id: "i-setup", type: "g7e.2xlarge", state: "stopped", setup: "ok" };
  images.images = [{ id: "ami-old", name: "old", state: "ready", version: IMAGE_VERSION }];
  assert.deepEqual(await setup.remove(), ["i-gpu-1", "i-setup", "ami-old"]);
  assert.deepEqual(alarm.removed, ["i-gpu-1", "i-setup"]);
  assert.deepEqual(images.removed, ["ami-old"]);
});
