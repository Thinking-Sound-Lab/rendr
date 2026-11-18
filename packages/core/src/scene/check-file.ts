import { loadConfig, type RendrConfig } from "../config.ts";
import { estimateRender, GUESSED_SECONDS_PER_FRAME, type Estimate } from "../render/estimate.ts";
import { checkScene, type Issue } from "./checks.ts";
import { formatCheck } from "./format.ts";
import { inspectScene } from "./inspect.ts";
import { frameCount, type SceneReport } from "./report.ts";

export interface SceneCheck {
  report: SceneReport;
  issues: Issue[];
  estimate: Estimate;
  readyToRender: boolean;
  summary: string;
}

/** Inspect a .blend, list what would break a cloud render, and estimate its cost. */
export async function checkSceneFile(blendFile: string, config: RendrConfig = loadConfig()): Promise<SceneCheck> {
  const report = await inspectScene(blendFile);
  const issues = checkScene(report, config);
  const secondsPerFrame = GUESSED_SECONDS_PER_FRAME;
  const estimate = estimateRender({
    frames: Math.max(frameCount(report), 0),
    secondsPerFrame,
    machine: config.machine,
    vcpuQuota: config.vcpuQuota,
  });
  return {
    report,
    issues,
    estimate,
    readyToRender: !issues.some((issue) => issue.severity === "error"),
    summary: formatCheck({ report, issues, estimate, machine: config.machine, secondsPerFrame }),
  };
}
