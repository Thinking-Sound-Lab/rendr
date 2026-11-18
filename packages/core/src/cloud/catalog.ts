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

/** Price of keeping rendr's image in us-east-1 (EBS snapshot, standard tier), per GB-month of disk space it uses. */
export const SNAPSHOT_USD_PER_GB_MONTH = 0.05;

/** Catalog entry for a machine type the cloud reports, if rendr knows it. */
export function machineSpec(type: string): Machine | undefined {
  return Object.hasOwn(MACHINES, type) ? MACHINES[type as MachineType] : undefined;
}
