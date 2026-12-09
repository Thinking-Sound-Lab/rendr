/**
 * rendr's AWS adapters (`@rendr/core/aws`), for rendr's GPU server (packages/server), which does every customer's AWS
 * work in rendr's account. Clients never import this: their GPU work goes through the server (../rendr).
 */
export { DefaultVpc } from "./default-vpc.ts";
export { Ec2Images } from "./ec2-images.ts";
export { findInstances, launchFromImage, ownerTags, terminate, toSnapshot, type Ec2MachinesOptions } from "./ec2-instances.ts";
export { Ec2JobMachines } from "./ec2-job-machines.ts";
export { Ec2RenderMachines } from "./ec2-render-machines.ts";
export { Ec2SetupMachines } from "./ec2-setup-machines.ts";
export { CloudWatchIdleAlarm } from "./idle-alarm.ts";
export { S3JobStorage, type S3JobStorageOptions } from "./s3-job-storage.ts";
export { call, clientOptions, explainAwsError, GPU_ROLE, JOB_ROLE, SETUP_ROLE, TAGS, type AwsSettings } from "./session.ts";
