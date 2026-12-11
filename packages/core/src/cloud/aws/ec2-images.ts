import { CreateImageCommand, DeregisterImageCommand, DescribeImagesCommand, type EC2Client } from "@aws-sdk/client-ec2";

import { IMAGE_VERSION } from "../bootstrap.ts";
import type { GpuImage, ImageStore } from "../machine.ts";
import { call, GPU_NAME, GPU_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** EC2 image states; deregistered images are gone. */
const STATES: Record<string, GpuImage["state"]> = {
  pending: "pending",
  transient: "pending",
  available: "ready",
  failed: "failed",
  error: "failed",
  invalid: "failed",
  disabled: "failed",
};

/** rendr's image as an EC2 AMI in the user's account. Its disk copy is an EBS snapshot. */
export class Ec2Images implements ImageStore {
  #ec2: EC2Client;
  #settings: AwsSettings;

  constructor(ec2: EC2Client, settings: AwsSettings) {
    this.#ec2 = ec2;
    this.#settings = settings;
  }

  async list(): Promise<GpuImage[]> {
    const result = await call(this.#settings, "read EC2 images", () =>
      this.#ec2.send(new DescribeImagesCommand({ Owners: ["self"], Filters: [{ Name: `tag:${TAGS.role}`, Values: [GPU_ROLE] }] })),
    );
    return (result.Images ?? [])
      .filter((image) => image.ImageId && STATES[image.State ?? ""])
      .sort((a, b) => (b.CreationDate ?? "").localeCompare(a.CreationDate ?? ""))
      .map((image) => ({ id: image.ImageId!, name: image.Name ?? image.ImageId!, state: STATES[image.State!]!, version: imageVersion(image.Tags) }));
  }

  async capture(machineId: string, name: string): Promise<string> {
    try {
      return await this.#create(machineId, name);
    } catch (error) {
      if ((error as { name?: string }).name !== "InvalidAMIName.Duplicate") throw error;
      const existing = await call(this.#settings, "read EC2 images", () =>
        this.#ec2.send(new DescribeImagesCommand({ Owners: ["self"], Filters: [{ Name: "name", Values: [name] }] })),
      );
      const id = existing.Images?.[0]?.ImageId;
      if (!id) throw error;
      return id;
    }
  }

  async #create(machineId: string, name: string): Promise<string> {
    const tags = [
      { Key: "Name", Value: GPU_NAME },
      { Key: TAGS.role, Value: GPU_ROLE },
    ];
    // On the image only: what machines that start from it can rely on.
    const imageTags = [...tags, { Key: TAGS.imageVersion, Value: String(IMAGE_VERSION) }];
    const result = await call(this.#settings, "create EC2 images", () =>
      this.#ec2.send(
        new CreateImageCommand({
          InstanceId: machineId,
          Name: name,
          Description: "rendr GPU machine: Blender, the scratch disk and the idle timer",
          TagSpecifications: [
            { ResourceType: "image", Tags: imageTags },
            { ResourceType: "snapshot", Tags: tags },
          ],
        }),
      ),
    );
    if (!result.ImageId) throw new Error("AWS started saving the image but returned no id");
    return result.ImageId;
  }

  async remove(id: string): Promise<void> {
    await call(this.#settings, "delete EC2 images", () =>
      this.#ec2.send(new DeregisterImageCommand({ ImageId: id, DeleteAssociatedSnapshots: true })),
    );
  }
}

/** An image's version tag; an image made before versions were recorded is version 1. */
function imageVersion(tags: { Key?: string; Value?: string }[] | undefined): number {
  const value = Number(tags?.find((tag) => tag.Key === TAGS.imageVersion)?.Value);
  return Number.isInteger(value) && value > 0 ? value : 1;
}
