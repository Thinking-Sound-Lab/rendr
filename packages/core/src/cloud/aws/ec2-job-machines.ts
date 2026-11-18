import type { EC2Client } from "@aws-sdk/client-ec2";

import type { JobLaunch, JobMachines, JobMachineSnapshot } from "../machine.ts";
import { findInstances, launchFromImage, terminate, toSnapshot } from "./ec2-instances.ts";
import { JOB_NAME, JOB_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** Render job machines as EC2 instances, found by their rendr:role and rendr:job tags. */
export class Ec2JobMachines implements JobMachines {
  #ec2: EC2Client;
  #settings: AwsSettings;

  constructor(ec2: EC2Client, settings: AwsSettings) {
    this.#ec2 = ec2;
    this.#settings = settings;
  }

  async list(jobId?: string): Promise<JobMachineSnapshot[]> {
    const instances = await findInstances(this.#ec2, this.#settings, JOB_ROLE, jobId ? { [TAGS.job]: jobId } : {});
    return instances.flatMap((instance) => {
      const machine = toSnapshot(instance);
      const job = instance.Tags?.find((tag) => tag.Key === TAGS.job)?.Value;
      return machine && job ? [{ ...machine, jobId: job }] : [];
    });
  }

  async launch(spec: JobLaunch): Promise<string> {
    const tags = [
      { Key: "Name", Value: `${JOB_NAME} ${spec.jobId}` },
      { Key: TAGS.role, Value: JOB_ROLE },
      { Key: TAGS.job, Value: spec.jobId },
    ];
    return launchFromImage(this.#ec2, this.#settings, spec, tags, spec.startupScript);
  }

  async remove(id: string): Promise<void> {
    await terminate(this.#ec2, this.#settings, id);
  }
}
