import { DeleteAlarmsCommand, DescribeAlarmsCommand, PutMetricAlarmCommand, type CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import { DescribeInstancesCommand, type EC2Client } from "@aws-sdk/client-ec2";

import { systemClock, type Clock } from "../clock.ts";
import type { IdleAlarm } from "../machine.ts";
import { call, type AwsSettings } from "./session.ts";

/** EC2's basic monitoring reports CPU every 5 minutes. */
const PERIOD_SECONDS = 300;
/** An idle Ubuntu machine stays under this; Blender feeding the GPU keeps at least one core busy. */
const IDLE_CPU_PERCENT = 2;
const NAME_PREFIX = "rendr-gpu-idle-";
/**
 * EC2's listing lags a launch by a few seconds, so prune leaves alarms this new alone: otherwise a machine started
 * while it runs could lose its backstop.
 */
const PRUNE_AFTER_MS = 10 * 60_000;

/** A CloudWatch alarm that stops or deletes a machine after its CPU has been idle for a while. */
export class CloudWatchIdleAlarm implements IdleAlarm {
  #cloudwatch: CloudWatchClient;
  #ec2: EC2Client;
  #settings: AwsSettings;
  #clock: Clock;

  constructor(cloudwatch: CloudWatchClient, ec2: EC2Client, settings: AwsSettings, clock: Clock = systemClock) {
    this.#cloudwatch = cloudwatch;
    this.#ec2 = ec2;
    this.#settings = settings;
    this.#clock = clock;
  }

  async ensure(machineId: string, idleMinutes: number, then: "stop" | "remove"): Promise<void> {
    await call(this.#settings, "create CloudWatch alarms", () =>
      this.#cloudwatch.send(
        new PutMetricAlarmCommand({
          AlarmName: NAME_PREFIX + machineId,
          AlarmDescription: "Switches a rendr GPU machine off when it sits idle. Backup for the machine's own idle timer.",
          Namespace: "AWS/EC2",
          MetricName: "CPUUtilization",
          Dimensions: [{ Name: "InstanceId", Value: machineId }],
          Statistic: "Average",
          Period: PERIOD_SECONDS,
          EvaluationPeriods: Math.ceil((idleMinutes * 60) / PERIOD_SECONDS),
          Threshold: IDLE_CPU_PERCENT,
          ComparisonOperator: "LessThanThreshold",
          // A machine that's off reports nothing; that isn't idling.
          TreatMissingData: "notBreaching",
          AlarmActions: [`arn:aws:automate:${this.#settings.region}:ec2:${then === "remove" ? "terminate" : "stop"}`],
        }),
      ),
    );
  }

  async remove(machineId: string): Promise<void> {
    await call(this.#settings, "delete CloudWatch alarms", () =>
      this.#cloudwatch.send(new DeleteAlarmsCommand({ AlarmNames: [NAME_PREFIX + machineId] })),
    );
  }

  async prune(): Promise<void> {
    const alarms = await call(this.#settings, "read CloudWatch alarms", () =>
      this.#cloudwatch.send(new DescribeAlarmsCommand({ AlarmNamePrefix: NAME_PREFIX, AlarmTypes: ["MetricAlarm"] })),
    );
    const settled = this.#clock.now() - PRUNE_AFTER_MS;
    const names = (alarms.MetricAlarms ?? [])
      .filter((alarm) => (alarm.AlarmConfigurationUpdatedTimestamp?.getTime() ?? 0) <= settled)
      .flatMap((alarm) => alarm.AlarmName ?? []);
    if (!names.length) return;

    // Filtering by id, unlike asking for the ids, doesn't fail on machines EC2 has already forgotten.
    const instances = await call(this.#settings, "list EC2 machines", () =>
      this.#ec2.send(
        new DescribeInstancesCommand({
          Filters: [
            { Name: "instance-id", Values: names.map((name) => name.slice(NAME_PREFIX.length)) },
            { Name: "instance-state-name", Values: ["pending", "running", "stopping", "stopped", "shutting-down"] },
          ],
        }),
      ),
    );
    const live = new Set((instances.Reservations ?? []).flatMap((reservation) => reservation.Instances ?? []).map((instance) => instance.InstanceId));
    const stale = names.filter((name) => !live.has(name.slice(NAME_PREFIX.length)));
    if (stale.length) {
      await call(this.#settings, "delete CloudWatch alarms", () => this.#cloudwatch.send(new DeleteAlarmsCommand({ AlarmNames: stale })));
    }
  }
}
