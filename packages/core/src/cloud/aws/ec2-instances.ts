import {
  DescribeInstancesCommand,
  RunInstancesCommand,
  TerminateInstancesCommand,
  type _InstanceType,
  type EC2Client,
  type Instance,
  type Tag,
} from "@aws-sdk/client-ec2";

import type { MachineSnapshot, MachineState, RenderLaunch } from "../machine.ts";
import { call, TAGS, type AwsSettings } from "./session.ts";

/* EC2 requests shared by GPU machines, job machines and the machine being set up, which differ in their tags. */

/** EC2 states that count as an existing machine. Terminated machines are gone. */
const STATES: Record<string, MachineState> = {
  pending: "starting",
  running: "running",
  stopping: "stopping",
  "shutting-down": "stopping",
  stopped: "stopped",
};

/** rendr's instances with this role that still exist, newest first. `tags` narrows them further. */
export async function findInstances(ec2: EC2Client, settings: AwsSettings, role: string, tags: Record<string, string> = {}): Promise<Instance[]> {
  const result = await call(settings, "list EC2 machines", () =>
    ec2.send(
      new DescribeInstancesCommand({
        Filters: [
          { Name: `tag:${TAGS.role}`, Values: [role] },
          ...Object.entries(tags).map(([key, value]) => ({ Name: `tag:${key}`, Values: [value] })),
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

/**
 * Starts a GPU machine from rendr's image. When it switches itself off (idle timer, end of a job), it's
 * deleted, and so is its system disk, a fresh copy of the image's (the image records that from the machine
 * it was saved from).
 */
export async function launchFromImage(
  ec2: EC2Client,
  settings: AwsSettings,
  spec: RenderLaunch,
  tags: Tag[],
  startupScript?: string,
  /** EC2's idempotency token: the same request with it again returns the machine it started. */
  clientToken?: string,
): Promise<string> {
  const result = await call(settings, "create EC2 machines", () =>
    ec2.send(
      new RunInstancesCommand({
        ImageId: spec.imageId,
        InstanceType: spec.machineType as _InstanceType,
        MinCount: 1,
        MaxCount: 1,
        ClientToken: clientToken,
        // Default subnets give the machine a public address for outgoing traffic; the firewall blocks incoming.
        SubnetId: spec.subnetId,
        SecurityGroupIds: [spec.firewallId],
        UserData: startupScript === undefined ? undefined : Buffer.from(startupScript).toString("base64"),
        InstanceInitiatedShutdownBehavior: "terminate",
        MetadataOptions: { HttpTokens: "required", HttpEndpoint: "enabled" },
        TagSpecifications: [
          { ResourceType: "instance", Tags: tags },
          { ResourceType: "volume", Tags: tags },
        ],
      }),
    ),
  );
  const id = result.Instances?.[0]?.InstanceId;
  if (!id) throw new Error("AWS created the machine but returned no id");
  return id;
}

export interface Ec2MachinesOptions {
  /** Only this customer's machines: listed, and tagged when started (rendr's GPU server). */
  owner?: string;
  /**
   * Only machines no customer owns (no rendr:user tag): the admin's view, so `rendr gpu remove` can never delete a
   * customer's machine, even one started while it runs.
   */
  withoutOwner?: boolean;
}

/** The tags that narrow a listing to one customer, and mark a machine started for them. */
export function ownerTags(owner: string | undefined, launchId: string | undefined): { filter: Record<string, string>; tags: { Key: string; Value: string }[] } {
  const filter: Record<string, string> = owner ? { [TAGS.user]: owner } : {};
  const tags = [...(owner ? [{ Key: TAGS.user, Value: owner }] : []), ...(launchId ? [{ Key: TAGS.launch, Value: launchId }] : [])];
  return { filter, tags };
}

/** Deletes the instance, and with it its system disk. */
export async function terminate(ec2: EC2Client, settings: AwsSettings, id: string): Promise<void> {
  await call(settings, "delete EC2 machines", () => ec2.send(new TerminateInstancesCommand({ InstanceIds: [id] })));
}
