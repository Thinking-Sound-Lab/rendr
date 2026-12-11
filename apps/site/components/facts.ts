import { CLOUD_BLENDER, MACHINES, MAX_VCPUS_PER_CUSTOMER, type Machine } from "@rendr/core/catalog";

export { MAX_VCPUS_PER_CUSTOMER };

/**
 * What the home page says about rendr, worked out from core where core has it, so the words stay true when the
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

/** One build step and one preview on a project machine that was already on, measured on AWS on 2026-11-24. */
export const MEASURED = { buildSeconds: 13, previewSeconds: 29, firstStartMinutes: 4 };

/** Every GPU, cheapest first, at the price the server meters with. */
export const BY_PRICE = Object.values(MACHINES).sort((a, b) => a.usdPerHour - b.usdPerHour);
export const CHEAPEST = BY_PRICE[0]!;
export const DEAREST = BY_PRICE.at(-1)!;

/** How many machines of a type one account runs at once: the server's vCPU cap over the machine's vCPUs. */
export function atOnce(machine: Machine): number {
  return Math.floor(MAX_VCPUS_PER_CUSTOMER / machine.vcpus);
}

/** The most GPUs one render can use at once. */
export const MAX_GPUS = Math.max(...BY_PRICE.map(atOnce));

/** The smallest and largest GPU memory, in GB. */
export const MEMORY = { least: Math.min(...BY_PRICE.map((m) => m.gpuMemoryGb)), most: Math.max(...BY_PRICE.map((m) => m.gpuMemoryGb)) };

/**
 * A short session on a machine started for it: its first start, the measured build and preview, and, unless the agent
 * stops it, the idle minutes before it switches itself off. A machine is billed for its whole life.
 */
export function sessionUsd(machine: Machine, { idle }: { idle: boolean }): number {
  const seconds = MEASURED.firstStartMinutes * 60 + MEASURED.buildSeconds + MEASURED.previewSeconds + (idle ? IDLE_MINUTES * 60 : 0);
  return (seconds / 3600) * machine.usdPerHour;
}
