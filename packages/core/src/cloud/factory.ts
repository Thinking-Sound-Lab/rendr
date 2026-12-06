import { CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import { EC2Client } from "@aws-sdk/client-ec2";
import { S3Client } from "@aws-sdk/client-s3";
import { SSMClient } from "@aws-sdk/client-ssm";
import { STSClient } from "@aws-sdk/client-sts";

import { LocalBlenderPacker } from "../blender/pack.ts";
import { LocalBlenderScenes } from "../blender/scenes.ts";
import { loadConfig, type RendrConfig } from "../config.ts";
import { CloudProjects } from "../project/projects.ts";
import { GpuTasks } from "../project/tasks.ts";
import { RenderJobs } from "../render/jobs.ts";
import { RenderTimesFile } from "../render/times.ts";
import { DeepLearningImage } from "./aws/deep-learning-image.ts";
import { DefaultVpc } from "./aws/default-vpc.ts";
import { Ec2Images } from "./aws/ec2-images.ts";
import { Ec2JobMachines } from "./aws/ec2-job-machines.ts";
import { Ec2RenderMachines } from "./aws/ec2-render-machines.ts";
import { Ec2SetupMachines } from "./aws/ec2-setup-machines.ts";
import { CloudWatchIdleAlarm } from "./aws/idle-alarm.ts";
import { S3Downloads } from "./aws/s3-downloads.ts";
import { S3JobStorage } from "./aws/s3-job-storage.ts";
import { clientOptions, type AwsSettings } from "./aws/session.ts";
import { GpuService } from "./gpu-service.ts";
import { GpuSetup } from "./setup.ts";

export interface Gpu {
  /** Everyday control: status, start, stop. */
  service: GpuService;
  /** Making and deleting rendr's GPU image. */
  setup: GpuSetup;
  /** Rendering scenes on machines started for each job. */
  jobs: RenderJobs;
  /** A cloud project: one .blend, built, previewed and rendered on one GPU machine. */
  projects: CloudProjects;
  /** Model runs and LoRA training on the GPU image. */
  tasks: GpuTasks;
}

/**
 * rendr's GPU, wired to AWS. The one place that picks the cloud: everything else depends on the
 * cloud-neutral interfaces in machine.ts and setup.ts.
 */
export function createGpu(config: RendrConfig = loadConfig()): Gpu {
  const settings: AwsSettings = { region: config.region, profile: config.awsProfile };
  const options = clientOptions(settings);
  const ec2 = new EC2Client(options);
  const machines = new Ec2RenderMachines(ec2, settings);
  const setupMachines = new Ec2SetupMachines(ec2, settings);
  const images = new Ec2Images(ec2, settings);
  const network = new DefaultVpc(ec2, settings);
  const alarm = new CloudWatchIdleAlarm(new CloudWatchClient(options), ec2, settings);
  const jobMachines = new Ec2JobMachines(ec2, settings);
  const storage = new S3JobStorage(new S3Client(options), new STSClient(options), settings);

  return {
    service: new GpuService(
      { machines, images, network, alarm, setupMachines },
      { machineType: config.machine, idleStopMinutes: config.idleStopMinutes },
    ),
    setup: new GpuSetup(
      { setupMachines, images, machines, network, baseImages: new DeepLearningImage(new SSMClient(options), ec2, settings), alarm },
      {
        machineType: config.machine,
        blenderVersion: config.cloudBlenderVersion,
        idleStopMinutes: config.idleStopMinutes,
        maxRunHours: config.maxRunHours,
        diskGb: config.diskGb,
      },
    ),
    jobs: new RenderJobs(
      {
        machines: jobMachines,
        images,
        network,
        storage,
        alarm,
        packer: new LocalBlenderPacker(),
        times: new RenderTimesFile(),
      },
      { machineType: config.machine, vcpuQuota: config.vcpuQuota, idleStopMinutes: config.idleStopMinutes },
    ),
    projects: new CloudProjects(
      { machines: jobMachines, images, network, storage, alarm, scenes: new LocalBlenderScenes() },
      { machineType: config.machine, idleStopMinutes: config.idleStopMinutes, maxRunHours: config.maxRunHours, blenderVersion: config.cloudBlenderVersion },
    ),
    tasks: new GpuTasks(
      { machines: jobMachines, images, network, storage, alarm },
      { machineType: config.machine, idleStopMinutes: config.idleStopMinutes },
    ),
  };
}

/** Where the website's installer downloads the rendr command from, in this AWS account. For releasing rendr. */
export function createDownloads(config: RendrConfig = loadConfig()): S3Downloads {
  const settings: AwsSettings = { region: config.region, profile: config.awsProfile };
  const options = clientOptions(settings);
  return new S3Downloads(new S3Client(options), new STSClient(options), settings);
}
