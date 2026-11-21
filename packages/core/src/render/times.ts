import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import type { SceneReport } from "../scene/report.ts";
import { guessFrameTimes, type FrameTimes } from "./estimate.ts";

/** How long one scene's frames took on one machine type, as a render measured them. */
export interface MeasuredTimes {
  secondsPerFrame: number;
  startupMinutes: number;
  /** How many frames were timed. */
  frames: number;
  jobId: string;
  /** When rendr read the render's times (ISO). */
  measuredAt: string;
}

/** What rendr remembers of how long scenes took, so their estimates are measured rather than guessed. */
export interface RenderTimes {
  get(key: string): MeasuredTimes | undefined;
  record(key: string, times: MeasuredTimes): void;
}

/** Times hold for the same scene, rendered the same way, on the same machine type. */
export function renderTimesKey(report: SceneReport, machineType: string): string {
  const { x, y, percentage } = report.resolution;
  return [machineType, resolve(report.file), report.scene, report.engine, `${x}x${y} at ${percentage}%`, `${report.samples ?? "default"} samples`].join(" | ");
}

/** The scene's measured times if a render of it has measured them, otherwise a guess. */
export function knownFrameTimes(times: RenderTimes, report: SceneReport, machineType: string): FrameTimes {
  const measured = times.get(renderTimesKey(report, machineType));
  if (!measured) return guessFrameTimes(report);
  return {
    low: measured.secondsPerFrame,
    high: measured.secondsPerFrame,
    startupMinutes: measured.startupMinutes,
    measured: { jobId: measured.jobId, at: measured.measuredAt },
  };
}

export const RENDER_TIMES_FILE = join(homedir(), ".rendr", "render-times.json");

/** Scenes remembered; the oldest are forgotten past this. */
const KEEP = 200;

/** RenderTimes in a JSON file, oldest first. A missing or damaged file just means estimates are guesses. */
export class RenderTimesFile implements RenderTimes {
  #file: string;

  constructor(file = RENDER_TIMES_FILE) {
    this.#file = file;
  }

  get(key: string): MeasuredTimes | undefined {
    const times = this.#read()[key];
    return times && isMeasured(times) ? times : undefined;
  }

  record(key: string, times: MeasuredTimes): void {
    const all = this.#read();
    delete all[key];
    all[key] = times;
    mkdirSync(dirname(this.#file), { recursive: true });
    // Written whole, then moved into place, so a reader never sees half a file.
    const partial = `${this.#file}.${process.pid}.partial`;
    writeFileSync(partial, `${JSON.stringify(Object.fromEntries(Object.entries(all).slice(-KEEP)), null, 2)}\n`);
    renameSync(partial, this.#file);
  }

  #read(): Record<string, unknown> {
    try {
      const data: unknown = JSON.parse(readFileSync(this.#file, "utf8"));
      return typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
}

function isMeasured(value: unknown): value is MeasuredTimes {
  const times = value as Partial<MeasuredTimes>;
  return (
    typeof value === "object" &&
    value !== null &&
    [times.secondsPerFrame, times.startupMinutes, times.frames].every((n) => typeof n === "number" && Number.isFinite(n) && n > 0) &&
    typeof times.jobId === "string" &&
    typeof times.measuredAt === "string"
  );
}
