import { loadConfig, vcpuLimit, type RendrConfig } from "../config.ts";
import { estimateRange, type Estimate, type FrameTimes } from "../render/estimate.ts";
import { knownFrameTimes, RenderTimesFile, type RenderTimes } from "../render/times.ts";
import { checkScene, type Issue } from "./checks.ts";
import { formatCheck } from "./format.ts";
import { inspectScene } from "./inspect.ts";
import { frameCount, type SceneReport } from "./report.ts";

export interface SceneCheck {
  report: SceneReport;
  issues: Issue[];
  /** How long frames take: measured by an earlier render of the scene, or a guessed range. */
  times: FrameTimes;
  /** At the slow end of the times; `estimateLow` at the fast end, the same when they're measured. */
  estimate: Estimate;
  estimateLow: Estimate;
  readyToRender: boolean;
  summary: string;
}

/** Inspect a .blend, list what would break a cloud render, and estimate its cost. */
export async function checkSceneFile(blendFile: string, config: RendrConfig = loadConfig(), renderTimes: RenderTimes = new RenderTimesFile()): Promise<SceneCheck> {
  const report = await inspectScene(blendFile);
  const issues = checkScene(report, config);
  const times = knownFrameTimes(renderTimes, report, config.machine);
  const { low, high } = estimateRange({ frames: Math.max(frameCount(report), 0), machine: config.machine, vcpuQuota: vcpuLimit(config), times });
  return {
    report,
    issues,
    times,
    estimate: high,
    estimateLow: low,
    readyToRender: !issues.some((issue) => issue.severity === "error"),
    summary: formatCheck({ report, issues, low, high, times, machine: config.machine }),
  };
}
