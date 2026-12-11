import assert from "node:assert/strict";
import { test } from "node:test";

import type { EC2Client } from "@aws-sdk/client-ec2";
import { Ec2RenderMachines } from "@rendr/core/aws";

/** EC2 answering DescribeInstances with these machines, whatever the filters (the tag filter is EC2's job). */
function ec2With(instances: { id: string; user?: string }[]): EC2Client {
  return {
    send: async () => ({
      Reservations: [
        {
          Instances: instances.map((one) => ({
            InstanceId: one.id,
            InstanceType: "g6.xlarge",
            State: { Name: "running" },
            LaunchTime: new Date("2026-12-10T10:00:00Z"),
            Tags: [{ Key: "rendr:role", Value: "gpu" }, ...(one.user ? [{ Key: "rendr:user", Value: one.user }] : [])],
          })),
        },
      ],
    }),
  } as unknown as EC2Client;
}

test("the admin's view of GPU machines leaves out every customer's, so `rendr gpu remove` can't delete one", async () => {
  const ec2 = ec2With([{ id: "i-admin" }, { id: "i-customer", user: "user-mia" }]);
  const settings = { region: "us-east-1" };
  assert.deepEqual((await new Ec2RenderMachines(ec2, settings, { withoutOwner: true }).list()).map((one) => one.id), ["i-admin"]);
  assert.deepEqual((await new Ec2RenderMachines(ec2, settings).list()).map((one) => one.id).sort(), ["i-admin", "i-customer"]);
});
