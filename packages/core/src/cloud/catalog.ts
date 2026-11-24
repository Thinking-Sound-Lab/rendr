export interface Machine {
  instanceType: string;
  gpu: string;
  gpuMemoryGb: number;
  vcpus: number;
  /** Regular (on-demand) price in us-east-1, from the AWS Pricing API on 2026-11-11. */
  onDemandUsdPerHour: number;
}

export const MACHINES = {
  "g7e.2xlarge": {
    instanceType: "g7e.2xlarge",
    gpu: "RTX PRO 6000 Blackwell",
    gpuMemoryGb: 96,
    vcpus: 8,
    onDemandUsdPerHour: 3.3631,
  },
  "g6e.xlarge": {
    instanceType: "g6e.xlarge",
    gpu: "L40S",
    gpuMemoryGb: 45,
    vcpus: 4,
    onDemandUsdPerHour: 1.861,
  },
} as const satisfies Record<string, Machine>;

export type MachineType = keyof typeof MACHINES;

/**
 * Where a cloud project builds its scene. A small CPU machine, booted from rendr's GPU image so Blender
 * is already there. The image is a GPU AMI; booting it on this type is untested against AWS (tests never
 * call it). A separate CPU image is not built. Price is the published Linux on-demand rate in us-east-1.
 */
export const SCENE_MACHINE = {
  instanceType: "t3.large",
  vcpus: 2,
  memoryGb: 8,
  onDemandUsdPerHour: 0.0832,
} as const;

/** Price of keeping rendr's image in us-east-1 (EBS snapshot, standard tier), per GB-month of disk space it uses. */
export const SNAPSHOT_USD_PER_GB_MONTH = 0.05;

/** Catalog entry for a machine type the cloud reports, if rendr knows it. */
export function machineSpec(type: string): Machine | undefined {
  return Object.hasOwn(MACHINES, type) ? MACHINES[type as MachineType] : undefined;
}

/**
 * Blender versions the GPU machines can run, with the SHA-256 of the official Linux build from
 * download.blender.org/release. GPU machines check the download against it, so a mirror's copy is as
 * good as blender.org's. Add a version here to offer it.
 */
export const CLOUD_BLENDER: Record<string, { linuxX64Sha256: string }> = {
  "5.2.2": { linuxX64Sha256: "84098912789dc450e95697c4184fb8a90acbe5111c2ba4aede3fecb57806a168" },
};
