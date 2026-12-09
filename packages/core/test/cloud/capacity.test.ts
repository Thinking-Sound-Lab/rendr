import assert from "node:assert/strict";
import { test } from "node:test";

import { CloudError, machineTypeNamed, withOtherMachines } from "@rendr/core";

const ZONE = { networkId: "vpc-1", subnetId: "subnet-a", zone: "us-east-1a" };

test("rendr lists only the other GPU types the region offers, with their prices", async () => {
  const network = { placements: async (type: string) => (type === "g5.xlarge" ? [] : [ZONE]) };
  const error = (await withOtherMachines(new CloudError("no-capacity", "No free machines."), network, "g7e.2xlarge")) as CloudError;
  assert.equal(error.code, "no-capacity");
  assert.equal(
    error.message,
    [
      "AWS has no free g7e.2xlarge (RTX PRO 6000 Blackwell, 96 GB, $5.05/hour) in any zone right now, so nothing was started or charged. Other GPUs rendr can use here:",
      "  g6e.xlarge (L40S, 45 GB, $2.80/hour)",
      "  g6.xlarge (L4, 24 GB, $1.39/hour)",
      "Pick one and run the same command with `--machine <type>` (the MCP tools take `machine`), or try g7e.2xlarge again in a few minutes.",
    ].join("\n"),
  );
});

test("a type the region doesn't offer gets the same list; with nothing else offered, rendr says so", async () => {
  const offered = (await withOtherMachines(new CloudError("not-offered", "x"), { placements: async () => [ZONE] }, "g6.xlarge")) as CloudError;
  assert.match(offered.message, /^AWS doesn't offer g6\.xlarge .* in this region, so nothing was started or charged\. Other GPUs/);
  const none = (await withOtherMachines(new CloudError("no-capacity", "x"), { placements: async () => [] }, "g6.xlarge")) as CloudError;
  assert.match(none.message, /rendr has no other GPU types this region offers\. Try again in a few minutes\.$/);
});

test("other errors pass through, and a machine type must be one rendr knows", async () => {
  const quota = new CloudError("quota", "Your quota is used up.");
  assert.equal(await withOtherMachines(quota, { placements: async () => [ZONE] }, "g7e.2xlarge"), quota);
  assert.equal(machineTypeNamed("g6.xlarge"), "g6.xlarge");
  assert.throws(() => machineTypeNamed("p5.48xlarge"), (error: CloudError) => error.code === "invalid" && /g7e\.2xlarge, g6e\.xlarge, g6\.xlarge, g5\.xlarge/.test(error.message));
});
