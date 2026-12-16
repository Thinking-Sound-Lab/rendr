import { CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import { EC2Client } from "@aws-sdk/client-ec2";
import { S3Client } from "@aws-sdk/client-s3";
import { SSMClient } from "@aws-sdk/client-ssm";
import { STSClient } from "@aws-sdk/client-sts";

import { RendrAccount } from "../account/sign-in.ts";
import { LocalBlenderPacker } from "../blender/pack.ts";
import { LocalBlenderScenes } from "../blender/scenes.ts";
import { loadConfig, vcpuLimit, type RendrConfig } from "../config.ts";
import { ProductionAudio } from "../production/audio.ts";
import { Productions } from "../production/productions.ts";
import { CloudProjects } from "../project/projects.ts";
import { GpuTasks } from "../project/tasks.ts";
import { RenderJobs } from "../render/jobs.ts";
import { RenderTimesFile } from "../render/times.ts";
import { DeepLearningImage } from "./aws/deep-learning-image.ts";
import { DefaultVpc } from "./aws/default-vpc.ts";
import { Ec2Images } from "./aws/ec2-images.ts";
import { findInstances } from "./aws/ec2-instances.ts";
import { Ec2RenderMachines } from "./aws/ec2-render-machines.ts";
import { Ec2SetupMachines } from "./aws/ec2-setup-machines.ts";
import { CloudWatchIdleAlarm } from "./aws/idle-alarm.ts";
import { S3Downloads } from "./aws/s3-downloads.ts";
import { clientOptions, GPU_ROLE, JOB_ROLE, TAGS, type AwsSettings } from "./aws/session.ts";
import { GpuService } from "./gpu-service.ts";
import { GpuApi } from "./rendr/api.ts";
import { RendrAlarm, RendrGpuMachines, RendrImages, RendrJobMachines, RendrNetwork, RendrSetupState } from "./rendr/machines.ts";
import { RendrStorage } from "./rendr/storage.ts";
import { GpuSetup } from "./setup.ts";

export interface Gpu {
  /** Everyday control: status, start, stop. */
  service: GpuService;
  /** Rendering scenes on machines started for each job. */
  jobs: RenderJobs;
  /** A cloud project: one .blend, built, previewed and rendered on one GPU machine. */
  projects: CloudProjects;
  productions: Productions;
  audio: ProductionAudio;
  /** Model runs and LoRA training on the GPU image. */
  tasks: GpuTasks;
}

export interface GpuOptions {
  /** Who's calling. Defaults to this computer's sign-in (~/.rendr/credentials.json, or RENDR_API_KEY). */
  account?: Pick<RendrAccount, "withKey">;
  /** For tests: how requests reach the GPU server and storage. */
  fetch?: typeof fetch;
}

/**
 * rendr's GPU, for a customer: every machine and file goes through rendr's GPU server (config.gpuUrl), signed in with
 * this computer's rendr key, which starts machines in rendr's AWS account, charges them to the customer's balance and
 * keeps their files in their own folder. The services are the same ones that once called AWS themselves: only the
 * adapters (rendr/*.ts) changed.
 */
export function createGpu(config: RendrConfig = loadConfig(), options: GpuOptions = {}): Gpu {
  const account =
    options.account ?? new RendrAccount({ apiUrl: config.apiUrl, apiKey: process.env.RENDR_API_KEY, clientVersion: process.env.RENDR_VERSION, fetch: options.fetch });
  const api = new GpuApi({ gpuUrl: config.gpuUrl, account, clientVersion: process.env.RENDR_VERSION, fetch: options.fetch });
  const images = new RendrImages(api);
  const network = new RendrNetwork(api);
  const alarm = new RendrAlarm();
  const storage = new RendrStorage(api, options.fetch);
  const machines = new RendrJobMachines(api);

  return {
    service: new GpuService(
      { machines: new RendrGpuMachines(api), images, network, alarm, setupMachines: new RendrSetupState(api) },
      { machineType: config.machine, idleStopMinutes: config.idleStopMinutes },
    ),
    jobs: new RenderJobs(
      { machines, images, network, storage, alarm, packer: new LocalBlenderPacker(), times: new RenderTimesFile() },
      { machineType: config.machine, vcpuQuota: vcpuLimit(config), idleStopMinutes: config.idleStopMinutes },
    ),
    productions: new Productions(storage),
    audio: new ProductionAudio(api),
    projects: new CloudProjects(
      { machines, images, network, storage, alarm, scenes: new LocalBlenderScenes() },
      { machineType: config.machine, idleStopMinutes: config.idleStopMinutes, maxRunHours: config.maxRunHours, blenderVersion: config.cloudBlenderVersion },
    ),
    tasks: new GpuTasks({ machines, images, network, storage, alarm }, { machineType: config.machine, idleStopMinutes: config.idleStopMinutes }),
  };
}

export interface AdminGpu {
  /** Making and deleting rendr's GPU image. */
  setup: GpuSetup;
  /** How many customers' machines are on now; the image isn't deleted while any are. */
  customerMachines(): Promise<number>;
}

/**
 * rendr's own AWS account, for rendr's admin (`rendr gpu setup` and `remove`, on config.awsProfile): making the image
 * customers' machines start from. The one place outside packages/server that wires AWS in.
 */
export function createAdminGpu(config: RendrConfig = loadConfig()): AdminGpu {
  const settings: AwsSettings = { region: config.region, profile: config.awsProfile };
  const options = clientOptions(settings);
  const ec2 = new EC2Client(options);
  return {
    setup: new GpuSetup(
      {
        setupMachines: new Ec2SetupMachines(ec2, settings),
        images: new Ec2Images(ec2, settings),
        // Never customers' machines: setup's remove deletes every machine this lists.
        machines: new Ec2RenderMachines(ec2, settings, { withoutOwner: true }),
        network: new DefaultVpc(ec2, settings),
        baseImages: new DeepLearningImage(new SSMClient(options), ec2, settings),
        alarm: new CloudWatchIdleAlarm(new CloudWatchClient(options), ec2, settings),
      },
      {
        machineType: config.machine,
        blenderVersion: config.cloudBlenderVersion,
        idleStopMinutes: config.idleStopMinutes,
        maxRunHours: config.maxRunHours,
        diskGb: config.diskGb,
      },
    ),
    async customerMachines() {
      const [gpu, jobs] = await Promise.all([findCustomerInstances(ec2, settings, GPU_ROLE), findCustomerInstances(ec2, settings, JOB_ROLE)]);
      return gpu + jobs;
    },
  };
}

/** Customers' machines of one role that still exist. */
async function findCustomerInstances(ec2: EC2Client, settings: AwsSettings, role: string): Promise<number> {
  const instances = await findInstances(ec2, settings, role);
  return instances.filter((instance) => instance.Tags?.some((tag) => tag.Key === TAGS.user)).length;
}

/** Where the website's installer downloads the rendr command from, in this AWS account. For releasing rendr. */
export function createDownloads(config: RendrConfig = loadConfig()): S3Downloads {
  const settings: AwsSettings = { region: config.region, profile: config.awsProfile };
  const options = clientOptions(settings);
  return new S3Downloads(new S3Client(options), new STSClient(options), settings);
}
