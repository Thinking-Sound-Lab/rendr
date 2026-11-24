import assert from "node:assert/strict";
import { test } from "node:test";

import { CloudError, startMachine } from "@rendr/core";

import { FakeAlarm, FakeJobMachines } from "./fakes.ts";

const TARGET = {
  address: "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com",
  imageId: "ami-gpu",
  placements: [{ networkId: "vpc-1", subnetId: "subnet-a", zone: "us-east-1a" }],
  firewallId: "sg-1",
};
const SPEC = { target: TARGET, machineType: "m7i.large", jobId: "r-1", startupScript: "#!/bin/bash\n", idleStopMinutes: 15 };

test("a machine whose alarm can't be made is deleted, with whatever of its alarm was made", async () => {
  const machines = new FakeJobMachines();
  const alarm = new FakeAlarm();
  alarm.ensure = async () => {
    throw new CloudError("permission", "Your AWS sign-in isn't allowed to create CloudWatch alarms.");
  };
  await assert.rejects(startMachine({ machines, alarm }, SPEC), (error: CloudError) => error.code === "permission" && !/couldn't delete/.test(error.message));
  assert.deepEqual(machines.removed, ["i-job-1"]);
  assert.deepEqual(alarm.removed, ["i-job-1"]);
});

test("when the machine can't be deleted either, the error keeps the first problem and says what is still running", async () => {
  const machines = new FakeJobMachines();
  const alarm = new FakeAlarm();
  alarm.ensure = async () => {
    throw new CloudError("permission", "Your AWS sign-in isn't allowed to create CloudWatch alarms.");
  };
  machines.remove = async () => {
    throw new Error("RequestLimitExceeded");
  };
  await assert.rejects(
    startMachine({ machines, alarm }, SPEC),
    (error: CloudError) =>
      error.code === "permission" && error.message.startsWith("Your AWS sign-in isn't allowed to create CloudWatch alarms.") && /couldn't delete i-job-1 \(RequestLimitExceeded\)/.test(error.message),
  );
});
