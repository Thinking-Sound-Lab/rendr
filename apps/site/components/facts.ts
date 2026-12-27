import { CLOUD_BLENDER, MACHINES, MAX_VCPUS_PER_CUSTOMER } from "@rendr/core/catalog";

export { MAX_VCPUS_PER_CUSTOMER };

/**
 * What the pages say about rendr, worked out from core where core has it, so the words stay true when the
 * catalog changes.
 */

/** The Blender on rendr's image. */
export const BLENDER = Object.keys(CLOUD_BLENDER).at(-1) ?? "5.2";

/** Defaults from @rendr/core's config: a machine with nothing to do switches off, and none runs past its max hours. */
export const IDLE_MINUTES = 15;
export const MAX_HOURS = 6;

/** The GPU server's defaults (packages/server/src/settings.ts): what one account may keep and download. */
export const STORAGE_GB = 100;
export const DOWNLOAD_GB_PER_DAY = 50;
/** packages/infra's bucket lifecycle: a render job's files are deleted this many days after they're made. */
export const JOB_FILE_DAYS = 7;
/** packages/infra: how long the GPU server's logs are kept. */
export const LOG_DAYS = 30;

const machines = Object.values(MACHINES);

/** The most GPUs one render can use at once: the server's vCPU cap over a machine's vCPUs. */
export const MAX_GPUS = Math.max(...machines.map(machine => Math.floor(MAX_VCPUS_PER_CUSTOMER / machine.vcpus)));

/** The smallest and largest GPU memory, in GB. */
export const MEMORY = { least: Math.min(...machines.map(m => m.gpuMemoryGb)), most: Math.max(...machines.map(m => m.gpuMemoryGb)) };
