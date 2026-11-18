import { RunInstancesCommand, type _InstanceType, type EC2Client } from "@aws-sdk/client-ec2";

import type { MachineSnapshot, RenderLaunch, RenderMachines } from "../machine.ts";
import { findInstances, terminate, toSnapshot } from "./ec2-instances.ts";
import { call, GPU_NAME, GPU_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** GPU machines as EC2 instances started from rendr's image, found by their rendr:role tag. */
export class Ec2RenderMachines implements RenderMachines {
  #ec2: EC2Client;
  #settings: AwsSettings;

  constructor(ec2: EC2Client, settings: AwsSettings) {
    this.#ec2 = ec2;
    this.#settings = settings;
  }

  async list(): Promise<MachineSnapshot[]> {
    const instances = await findInstances(this.#ec2, this.#settings, GPU_ROLE);
    return instances.map(toSnapshot).filter((machine) => machine !== undefined);
  }

  async launch(spec: RenderLaunch): Promise<string> {
    const tags = [
      { Key: "Name", Value: GPU_NAME },
      { Key: TAGS.role, Value: GPU_ROLE },
    ];
    const result = await call(this.#settings, "create EC2 machines", () =>
      this.#ec2.send(
        new RunInstancesCommand({
          ImageId: spec.imageId,
          InstanceType: spec.machineType as _InstanceType,
          MinCount: 1,
          MaxCount: 1,
          // Default subnets give the machine a public address for outgoing traffic; the firewall blocks incoming.
          SubnetId: spec.subnetId,
          SecurityGroupIds: [spec.firewallId],
          // When the machine's idle timer switches it off, delete it. Its system disk, a fresh copy of the
          // image's, is deleted with it (the image records that from the machine it was saved from).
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

  async remove(id: string): Promise<void> {
    await terminate(this.#ec2, this.#settings, id);
  }
}
