import { MACHINES, type MachineType } from "../cloud/catalog.ts";

/** Placeholder until a cloud test run measures real per-frame times. */
export const GUESSED_SECONDS_PER_FRAME = 1;

/** Below this, an extra machine costs more in boot time than it saves. */
const MIN_FRAMES_PER_MACHINE = 100;

export interface EstimateInput {
  frames: number;
  secondsPerFrame: number;
  machine: MachineType;
  vcpuQuota: number;
  /** Minutes each machine spends booting and loading Blender before its first frame. */
  startupMinutes?: number;
  /** Use this many machines instead of choosing. */
  machines?: number;
}

export interface Estimate {
  machines: number;
  gpuHours: number;
  costUsd: number;
  wallMinutes: number;
}

export function estimateRender(input: EstimateInput): Estimate {
  const machine = MACHINES[input.machine];
  const startupMinutes = input.startupMinutes ?? 5;
  const maxMachines = Math.floor(input.vcpuQuota / machine.vcpus);
  if (maxMachines < 1) {
    throw new Error(`A ${input.vcpuQuota}-vCPU quota can't run ${machine.instanceType}, which needs ${machine.vcpus} vCPUs.`);
  }

  const machines = input.machines ?? Math.max(1, Math.min(maxMachines, Math.ceil(input.frames / MIN_FRAMES_PER_MACHINE)));
  const renderHours = (input.frames * input.secondsPerFrame) / 3600;
  const gpuHours = renderHours + (machines * startupMinutes) / 60;
  return {
    machines,
    gpuHours,
    costUsd: gpuHours * machine.onDemandUsdPerHour,
    wallMinutes: startupMinutes + (renderHours * 60) / machines,
  };
}
