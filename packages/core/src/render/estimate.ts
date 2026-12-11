import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { outputSize, type SceneReport } from "../scene/report.ts";

/** Below this much rendering per machine, another machine costs more in startup than it saves in time. */
const MIN_RENDER_MINUTES_PER_MACHINE = 10;

/** Booting, downloading the scene and Blender's first-frame warm-up, until a render measures them. */
const GUESSED_STARTUP_MINUTES = 5;

/** Billed time a machine can't see itself: EC2 starting it before it boots, and switching it off. */
const UNSEEN_MINUTES = 0.5;

/** Frames a test renders to time a scene, spread across its range. */
export const TEST_FRAMES = 4;

/**
 * How long a scene's frames take on one machine type: measured by an earlier render of it, or guessed from its
 * engine and size until then. A guess is a range, as wide as scenes vary; a measurement is one figure.
 */
export interface FrameTimes {
  /** Seconds per frame once Blender is going: the fast and slow ends of a guess, the same when measured. */
  low: number;
  high: number;
  /** Minutes from starting a machine to its steady rendering: booting, downloading the scene, warming up. */
  startupMinutes: number;
  /** The render that measured them. */
  measured?: { jobId: string; at: string };
}

/** Seconds per 1920×1080 frame on rendr's GPUs, by engine. Cycles varies most, with samples, light and scene. */
const GUESSES: Record<string, [number, number]> = {
  CYCLES: [5, 30],
  BLENDER_EEVEE: [1, 5],
  BLENDER_EEVEE_NEXT: [1, 5],
  BLENDER_WORKBENCH: [0.5, 2],
};

/** A range wide enough for most scenes like this one; frames take longer the more pixels they have. */
export function guessFrameTimes(report: Pick<SceneReport, "engine" | "resolution">): FrameTimes {
  const [low, high] = GUESSES[report.engine] ?? GUESSES.CYCLES!;
  const size = outputSize(report);
  const scale = Math.max(0.1, (size.x * size.y) / (1920 * 1080));
  return { low: tenths(low * scale), high: tenths(high * scale), startupMinutes: GUESSED_STARTUP_MINUTES };
}

export interface EstimateInput {
  frames: number;
  secondsPerFrame: number;
  machine: MachineType;
  vcpuQuota: number;
  /** Minutes each machine spends before its steady rendering. */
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
  const startupMinutes = input.startupMinutes ?? GUESSED_STARTUP_MINUTES;
  const maxMachines = Math.floor(input.vcpuQuota / machine.vcpus);
  if (maxMachines < 1) {
    throw new Error(`rendr's limit of ${input.vcpuQuota} vCPUs at once for one account can't run ${machine.instanceType}, which needs ${machine.vcpus} vCPUs.`);
  }

  const renderMinutes = (input.frames * input.secondsPerFrame) / 60;
  const machines = input.machines ?? Math.max(1, Math.min(maxMachines, Math.ceil(renderMinutes / MIN_RENDER_MINUTES_PER_MACHINE)));
  const gpuHours = (renderMinutes + machines * startupMinutes) / 60;
  return {
    machines,
    gpuHours,
    costUsd: gpuHours * machine.usdPerHour,
    wallMinutes: startupMinutes + renderMinutes / machines,
  };
}

/** The estimate at the fast and slow ends of the frame times. Machines are picked for the slow end. */
export function estimateRange(input: Omit<EstimateInput, "secondsPerFrame" | "startupMinutes"> & { times: FrameTimes }): { low: Estimate; high: Estimate } {
  const { times, ...rest } = input;
  const high = estimateRender({ ...rest, secondsPerFrame: times.high, startupMinutes: times.startupMinutes });
  const low = estimateRender({ ...rest, secondsPerFrame: times.low, startupMinutes: times.startupMinutes, machines: high.machines });
  return { low, high };
}

/** What one machine of a job recorded (its chunks/<n>.times), in seconds since 1970. */
export interface MachineTimes {
  /** Unknown off Linux. */
  booted: number | null;
  started: number;
  /** When each frame was written, in order. */
  frames: number[];
}

/**
 * Frame times from what a job's machines recorded: the typical gap between two frames, and the time until a
 * machine's first frame less that frame's own share. Undefined until some machine has written two frames.
 */
export function measureFrameTimes(machines: MachineTimes[]): { secondsPerFrame: number; startupMinutes: number; frames: number } | undefined {
  const gaps = machines.flatMap(({ frames }) => frames.slice(1).map((time, index) => time - frames[index]!));
  if (gaps.length === 0) return undefined;
  const secondsPerFrame = median(gaps);
  const startups = machines.filter(({ frames }) => frames.length > 0).map(({ booted, started, frames }) => frames[0]! - (booted ?? started) - secondsPerFrame);
  return {
    secondsPerFrame: tenths(secondsPerFrame),
    startupMinutes: tenths(UNSEEN_MINUTES + Math.max(0, median(startups)) / 60),
    frames: machines.reduce((sum, { frames }) => sum + frames.length, 0),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function tenths(value: number): number {
  return Math.max(0.1, Math.round(value * 10) / 10);
}
