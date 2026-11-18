import assert from "node:assert/strict";
import { test } from "node:test";

import { estimateRender } from "@rendr/core";

test("estimate uses as many machines as the quota allows for long renders", () => {
  const estimate = estimateRender({ frames: 3600, secondsPerFrame: 1, machine: "g7e.2xlarge", vcpuQuota: 32 });
  assert.equal(estimate.machines, 4);
  assert.equal(estimate.wallMinutes, 5 + 60 / 4);
});

test("estimate uses one machine for short renders", () => {
  const estimate = estimateRender({ frames: 48, secondsPerFrame: 1, machine: "g7e.2xlarge", vcpuQuota: 32 });
  assert.equal(estimate.machines, 1);
});
