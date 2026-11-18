import { DescribeInstancesCommand, TerminateInstancesCommand, type EC2Client, type Instance } from "@aws-sdk/client-ec2";

import type { MachineSnapshot, MachineState } from "../machine.ts";
import { call, TAGS, type AwsSettings } from "./session.ts";

/* EC2 requests shared by the GPU machines and the machine being set up, which differ only in their role tag. */

/** EC2 states that count as an existing machine. Terminated machines are gone. */
const STATES: Record<string, MachineState> = {
  pending: "starting",
  running: "running",
  stopping: "stopping",
  "shutting-down": "stopping",
  stopped: "stopped",
};

/** rendr's instances with this role that still exist, newest first. */
export async function findInstances(ec2: EC2Client, settings: AwsSettings, role: string): Promise<Instance[]> {
  const result = await call(settings, "list EC2 machines", () =>
    ec2.send(
      new DescribeInstancesCommand({
        Filters: [
          { Name: `tag:${TAGS.role}`, Values: [role] },
          { Name: "instance-state-name", Values: Object.keys(STATES) },
        ],
      }),
    ),
  );
  return (result.Reservations ?? [])
    .flatMap((reservation) => reservation.Instances ?? [])
    .sort((a, b) => (b.LaunchTime?.getTime() ?? 0) - (a.LaunchTime?.getTime() ?? 0));
}

export function toSnapshot(instance: Instance): MachineSnapshot | undefined {
  const state = STATES[instance.State?.Name ?? ""];
  if (!instance.InstanceId || !state) return undefined;
  return {
    id: instance.InstanceId,
    type: instance.InstanceType ?? "unknown",
    state,
    // EC2 resets LaunchTime every time a stopped machine starts.
    startedAt: state === "starting" || state === "running" ? instance.LaunchTime : undefined,
    zone: instance.Placement?.AvailabilityZone,
  };
}

/** Deletes the instance, and with it its system disk. */
export async function terminate(ec2: EC2Client, settings: AwsSettings, id: string): Promise<void> {
  await call(settings, "delete EC2 machines", () => ec2.send(new TerminateInstancesCommand({ InstanceIds: [id] })));
}
