import type { EC2Client } from "@aws-sdk/client-ec2";

import type { MachineSnapshot, RenderLaunch, RenderMachines } from "../machine.ts";
import { findInstances, launchFromImage, terminate, toSnapshot } from "./ec2-instances.ts";
import { GPU_NAME, GPU_ROLE, TAGS, type AwsSettings } from "./session.ts";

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
    return launchFromImage(this.#ec2, this.#settings, spec, [
      { Key: "Name", Value: GPU_NAME },
      { Key: TAGS.role, Value: GPU_ROLE },
    ]);
  }

  async remove(id: string): Promise<void> {
    await terminate(this.#ec2, this.#settings, id);
  }
}
