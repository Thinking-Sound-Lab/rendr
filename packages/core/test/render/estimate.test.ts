import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { estimateRange, estimateRender, guessFrameTimes, measureFrameTimes, RenderTimesFile } from "@rendr/core";

test("estimate uses as many machines as the quota allows for long renders", () => {
  const estimate = estimateRender({ frames: 3600, secondsPerFrame: 1, machine: "g7e.2xlarge", vcpuQuota: 32 });
  assert.equal(estimate.machines, 4);
  assert.equal(estimate.wallMinutes, 5 + 60 / 4);
});

test("estimate uses one machine for short renders", () => {
  const estimate = estimateRender({ frames: 48, secondsPerFrame: 1, machine: "g7e.2xlarge", vcpuQuota: 32 });
  assert.equal(estimate.machines, 1);
});

test("a guess is a range by engine, for the frame's size", () => {
  assert.deepEqual(guessFrameTimes({ engine: "CYCLES", resolution: { x: 1920, y: 1080, percentage: 100 } }), { low: 5, high: 30, startupMinutes: 5 });
  assert.deepEqual(guessFrameTimes({ engine: "CYCLES", resolution: { x: 3840, y: 2160, percentage: 50 } }), { low: 5, high: 30, startupMinutes: 5 });
  assert.deepEqual(guessFrameTimes({ engine: "CYCLES", resolution: { x: 3840, y: 2160, percentage: 100 } }), { low: 20, high: 120, startupMinutes: 5 });
  assert.deepEqual(guessFrameTimes({ engine: "BLENDER_EEVEE", resolution: { x: 1920, y: 1080, percentage: 100 } }), { low: 1, high: 5, startupMinutes: 5 });
});

test("a range picks machines for the slow end and costs both ends with them", () => {
  const { low, high } = estimateRange({ frames: 475, machine: "g7e.2xlarge", vcpuQuota: 32, times: { low: 5, high: 30, startupMinutes: 5 } });
  assert.deepEqual([low.machines, high.machines], [4, 4]);
  assert.ok(low.costUsd < high.costUsd);
});

test("measured times are the typical gap between frames, and the time to a machine's first", () => {
  // Last night's test: a machine booted, wrote its first frame 270 s later and the next 15.5 s after that.
  assert.deepEqual(measureFrameTimes([{ booted: 1000, started: 1010, frames: [1270, 1285.5] }]), { secondsPerFrame: 15.5, startupMinutes: 4.7, frames: 2 });
  // One frame says nothing about the steady pace.
  assert.equal(measureFrameTimes([{ booted: null, started: 1000, frames: [1100] }]), undefined);
  // A slow outlier doesn't move the median far.
  const steady = [0, 8, 16, 24, 32, 72].map((t) => 2000 + t);
  assert.equal(measureFrameTimes([{ booted: null, started: 1900, frames: steady }])?.secondsPerFrame, 8);
});

test("the times file keeps the latest measurement per scene and shrugs off damage", () => {
  const file = join(mkdtempSync(join(tmpdir(), "rendr-times-")), "render-times.json");
  const times = new RenderTimesFile(file);
  assert.equal(times.get("scene"), undefined);
  const measured = { secondsPerFrame: 8, startupMinutes: 4, frames: 4, jobId: "job-1", measuredAt: "2026-11-22T10:00:00.000Z" };
  times.record("scene", measured);
  times.record("scene", { ...measured, jobId: "job-2" });
  assert.equal(new RenderTimesFile(file).get("scene")?.jobId, "job-2");
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8"))), ["scene"]);

  writeFileSync(file, '{"scene": {"secondsPerFrame": "fast"}}');
  assert.equal(times.get("scene"), undefined);
  writeFileSync(file, "not json");
  assert.equal(times.get("scene"), undefined);
  times.record("other", measured);
  assert.equal(times.get("other")?.jobId, "job-1");
});
