import { DescribeImagesCommand, type EC2Client } from "@aws-sdk/client-ec2";
import { GetParameterCommand, type SSMClient } from "@aws-sdk/client-ssm";

import type { BaseImage, ImageCatalog } from "../setup.ts";
import { call, type AwsSettings } from "./session.ts";

/** Public parameter AWS updates with each release of the image. */
const LATEST_IMAGE = "/aws/service/deeplearning/ami/x86_64/base-oss-nvidia-driver-gpu-ubuntu-24.04/latest/ami-id";

/**
 * AWS's Deep Learning Base OSS Nvidia Driver GPU image (Ubuntu 24.04): Ubuntu with the NVIDIA open driver,
 * maintained by AWS, with G6e and G7e machines listed as supported.
 */
export class DeepLearningImage implements ImageCatalog {
  #ssm: SSMClient;
  #ec2: EC2Client;
  #settings: AwsSettings;

  constructor(ssm: SSMClient, ec2: EC2Client, settings: AwsSettings) {
    this.#ssm = ssm;
    this.#ec2 = ec2;
    this.#settings = settings;
  }

  async baseImage(): Promise<BaseImage> {
    const parameter = await call(this.#settings, "read AWS's public image list", () =>
      this.#ssm.send(new GetParameterCommand({ Name: LATEST_IMAGE })),
    );
    const id = parameter.Parameter?.Value;
    if (!id) throw new Error(`AWS returned no image for ${LATEST_IMAGE}`);

    const result = await call(this.#settings, "read EC2 images", () => this.#ec2.send(new DescribeImagesCommand({ ImageIds: [id] })));
    const image = result.Images?.[0];
    const rootDevice = image?.RootDeviceName;
    const rootDiskGb = image?.BlockDeviceMappings?.find((mapping) => mapping.DeviceName === rootDevice)?.Ebs?.VolumeSize;
    if (!image || !rootDevice || !rootDiskGb) throw new Error(`Image ${id} doesn't list its system disk`);
    return { id, name: image.Name ?? id, rootDevice, rootDiskGb };
  }
}
