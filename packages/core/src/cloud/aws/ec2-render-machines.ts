import type { EC2Client } from "@aws-sdk/client-ec2";

import type { MachineSnapshot, RenderLaunch, RenderMachines } from "../machine.ts";
import { findInstances, launchFromImage, ownerTags, terminate, toSnapshot, type Ec2MachinesOptions } from "./ec2-instances.ts";
import { GPU_NAME, GPU_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** GPU machines as EC2 instances started from rendr's image, found by their rendr:role tag. */
export class Ec2RenderMachines implements RenderMachines {
  #ec2: EC2Client;
  #settings: AwsSettings;
  #owner: string | undefined;
  #withoutOwner: boolean;

  constructor(ec2: EC2Client, settings: AwsSettings, options: Ec2MachinesOptions = {}) {
    this.#ec2 = ec2;
    this.#settings = settings;
    this.#owner = options.owner;
    this.#withoutOwner = options.withoutOwner ?? false;
  }

  async list(): Promise<MachineSnapshot[]> {
    const instances = await findInstances(this.#ec2, this.#settings, GPU_ROLE, ownerTags(this.#owner, undefined).filter);
    return instances
      .filter((instance) => !this.#withoutOwner || !instance.Tags?.some((tag) => tag.Key === TAGS.user))
      .map(toSnapshot)
      .filter((machine) => machine !== undefined);
  }

  /**
   * On rendr's GPU server a customer's plain GPU machine gets a startup script too (the storage preamble), and
   * `launchId` tags it and makes the request idempotent.
   */
  async launch(spec: RenderLaunch, startupScript?: string, launchId?: string): Promise<string> {
    return launchFromImage(
      this.#ec2,
      this.#settings,
      spec,
      [{ Key: "Name", Value: GPU_NAME }, { Key: TAGS.role, Value: GPU_ROLE }, ...ownerTags(this.#owner, launchId).tags],
      startupScript,
      launchId,
    );
  }

  async remove(id: string): Promise<void> {
    await terminate(this.#ec2, this.#settings, id);
  }
}
