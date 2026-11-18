import {
  CreateTagsCommand,
  GetConsoleOutputCommand,
  RunInstancesCommand,
  type _InstanceType,
  type EC2Client,
  type RunInstancesCommandInput,
} from "@aws-sdk/client-ec2";

import type { SetupLaunch, SetupMachines, SetupMachineSnapshot, SetupState } from "../setup.ts";
import { findInstances, terminate, toSnapshot } from "./ec2-instances.ts";
import { call, explainAwsError, SETUP_NAME, SETUP_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** The EC2 instance that sets itself up to become rendr's image. */
export class Ec2SetupMachines implements SetupMachines {
  #ec2: EC2Client;
  #settings: AwsSettings;

  constructor(ec2: EC2Client, settings: AwsSettings) {
    this.#ec2 = ec2;
    this.#settings = settings;
  }

  async find(): Promise<SetupMachineSnapshot | undefined> {
    const [instance] = await findInstances(this.#ec2, this.#settings, SETUP_ROLE);
    const machine = instance && toSnapshot(instance);
    if (!machine) return undefined;
    const setup = instance.Tags?.find((tag) => tag.Key === TAGS.setup)?.Value;
    return { ...machine, setup: setup === "ok" || setup === "failed" ? setup : "in-progress" };
  }

  async check(spec: SetupLaunch): Promise<void> {
    try {
      await this.#ec2.send(new RunInstancesCommand(launchInput(spec, true)));
    } catch (error) {
      // A dry run that would have worked reports itself as this error.
      if ((error as { name?: string }).name === "DryRunOperation") return;
      throw explainAwsError(error, this.#settings, "create EC2 machines");
    }
  }

  async launch(spec: SetupLaunch): Promise<string> {
    const result = await call(this.#settings, "create EC2 machines", () =>
      this.#ec2.send(new RunInstancesCommand(launchInput(spec, false))),
    );
    const id = result.Instances?.[0]?.InstanceId;
    if (!id) throw new Error("AWS created the machine but returned no id");
    return id;
  }

  async bootLog(id: string): Promise<string> {
    const result = await call(this.#settings, "read EC2 console output", () =>
      this.#ec2.send(new GetConsoleOutputCommand({ InstanceId: id, Latest: true })),
    );
    return result.Output ? Buffer.from(result.Output, "base64").toString("utf8") : "";
  }

  async markSetup(id: string, state: SetupState): Promise<void> {
    await call(this.#settings, "tag EC2 machines", () =>
      this.#ec2.send(new CreateTagsCommand({ Resources: [id], Tags: [{ Key: TAGS.setup, Value: state }] })),
    );
  }

  async remove(id: string): Promise<void> {
    await terminate(this.#ec2, this.#settings, id);
  }
}

function launchInput(spec: SetupLaunch, dryRun: boolean): RunInstancesCommandInput {
  const tags = [
    { Key: "Name", Value: SETUP_NAME },
    { Key: TAGS.role, Value: SETUP_ROLE },
  ];
  return {
    DryRun: dryRun,
    ImageId: spec.image.id,
    InstanceType: spec.machineType as _InstanceType,
    MinCount: 1,
    MaxCount: 1,
    // Default subnets give the machine a public address for outgoing traffic; the firewall blocks incoming.
    SubnetId: spec.subnetId,
    SecurityGroupIds: spec.firewallId ? [spec.firewallId] : undefined,
    UserData: Buffer.from(spec.firstBootScript).toString("base64"),
    // Setup switches the machine off when it's done. Keep it, so its disk can be saved as the image.
    InstanceInitiatedShutdownBehavior: "stop",
    BlockDeviceMappings: [
      {
        DeviceName: spec.image.rootDevice,
        // GPU machines started from the image inherit these settings, deleting their disk with them included.
        Ebs: { VolumeSize: spec.diskGb, VolumeType: "gp3", DeleteOnTermination: true, Encrypted: true },
      },
    ],
    MetadataOptions: { HttpTokens: "required", HttpEndpoint: "enabled" },
    TagSpecifications: [
      { ResourceType: "instance", Tags: [...tags, { Key: TAGS.setup, Value: "in-progress" }] },
      { ResourceType: "volume", Tags: tags },
    ],
  };
}
