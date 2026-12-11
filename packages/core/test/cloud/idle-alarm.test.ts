import assert from "node:assert/strict";
import { test } from "node:test";

import { DeleteAlarmsCommand, DescribeAlarmsCommand, type CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import type { EC2Client } from "@aws-sdk/client-ec2";
import { CloudWatchIdleAlarm } from "@rendr/core/aws";

import { FakeClock } from "./fakes.ts";

test("prune deletes alarms of machines that are gone, but leaves a new one EC2 may not list yet", async () => {
  const clock = new FakeClock();
  const minutesAgo = (minutes: number) => new Date(clock.now() - minutes * 60_000);
  const deleted: string[][] = [];
  const cloudwatch = {
    send: async (command: unknown) => {
      if (command instanceof DescribeAlarmsCommand) {
        return {
          MetricAlarms: [
            { AlarmName: "rendr-gpu-idle-i-gone", AlarmConfigurationUpdatedTimestamp: minutesAgo(90) },
            { AlarmName: "rendr-gpu-idle-i-just-started", AlarmConfigurationUpdatedTimestamp: minutesAgo(1) },
          ],
        };
      }
      if (command instanceof DeleteAlarmsCommand) deleted.push(command.input.AlarmNames ?? []);
      return {};
    },
  } as unknown as CloudWatchClient;
  // EC2 lists neither: one is gone, the other was started a moment ago and isn't listed yet.
  const ec2 = { send: async () => ({ Reservations: [] }) } as unknown as EC2Client;

  await new CloudWatchIdleAlarm(cloudwatch, ec2, { region: "us-east-1" }, clock).prune();
  assert.deepEqual(deleted, [["rendr-gpu-idle-i-gone"]]);
});
