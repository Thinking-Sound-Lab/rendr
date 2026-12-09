export interface Machine {
  instanceType: string;
  gpu: string;
  gpuMemoryGb: number;
  vcpus: number;
  /** What AWS charges rendr: the regular (on-demand) price in us-east-1, from the AWS Pricing API on 2026-11-11. */
  onDemandUsdPerHour: number;
  /**
   * What a customer pays rendr per hour, for the machine's whole life (booting and idle included), charged by the
   * second from their balance. Every price a customer sees is this one; the server meters with it too.
   */
  usdPerHour: number;
}

export const MACHINES = {
  "g7e.2xlarge": {
    instanceType: "g7e.2xlarge",
    gpu: "RTX PRO 6000 Blackwell",
    gpuMemoryGb: 96,
    vcpus: 8,
    onDemandUsdPerHour: 3.3631,
    usdPerHour: 5.05,
  },
  "g6e.xlarge": {
    instanceType: "g6e.xlarge",
    gpu: "L40S",
    gpuMemoryGb: 45,
    vcpus: 4,
    onDemandUsdPerHour: 1.861,
    usdPerHour: 2.8,
  },
  // Smaller and cheaper, for when AWS has none of the above free. Prices from the AWS Pricing API on 2026-11-24.
  "g6.xlarge": {
    instanceType: "g6.xlarge",
    gpu: "L4",
    gpuMemoryGb: 24,
    vcpus: 4,
    onDemandUsdPerHour: 0.8048,
    usdPerHour: 1.39,
  },
  "g5.xlarge": {
    instanceType: "g5.xlarge",
    gpu: "A10G",
    gpuMemoryGb: 24,
    vcpus: 4,
    onDemandUsdPerHour: 1.006,
    usdPerHour: 1.51,
  },
} as const satisfies Record<string, Machine>;

export type MachineType = keyof typeof MACHINES;

/**
 * The most vCPUs of machines rendr's GPU server runs for one account at once (its RENDR_MAX_VCPUS_PER_CUSTOMER
 * default), so render plans split frames among as many machines as the server will start.
 */
export const MAX_VCPUS_PER_CUSTOMER = 16;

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
