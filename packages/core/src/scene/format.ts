import { basename } from "node:path";

import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import type { Estimate } from "../render/estimate.ts";
import type { Issue, Severity } from "./checks.ts";
import { frameCount, outputSize, type SceneReport } from "./report.ts";

const ENGINE_NAMES: Record<string, string> = {
  CYCLES: "Cycles",
  BLENDER_EEVEE: "EEVEE",
  BLENDER_WORKBENCH: "Workbench",
};

const SEVERITY_MARKS: Record<Severity, string> = { error: "✗", warning: "!", info: "·" };

function duration(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export interface FormatInput {
  report: SceneReport;
  issues: Issue[];
  estimate: Estimate;
  machine: MachineType;
  secondsPerFrame: number;
}

/** Plain-text summary shared by the CLI and the MCP tools. */
export function formatCheck({ report, issues, estimate, machine, secondsPerFrame }: FormatInput): string {
  const frames = frameCount(report);
  const size = outputSize(report);
  const engine = ENGINE_NAMES[report.engine] ?? report.engine;
  const samples = report.samples === null ? "" : `, ${report.samples} samples`;
  const lines = [
    `${basename(report.file)} · scene "${report.scene}" · saved with Blender ${report.savedWithVersion}`,
    `Engine   ${engine}${samples}`,
    `Frames   ${report.frameStart}–${report.frameEnd} · ${frames} frames at ${report.fps} fps (${duration(frames / report.fps)})`,
    `Output   ${size.x}×${size.y}`,
    "",
  ];

  const errors = issues.filter((issue) => issue.severity === "error").length;
  if (issues.length === 0) {
    lines.push("No problems found.");
  } else {
    lines.push(errors > 0 ? `Problems (${errors} must be fixed before rendering)` : "Notes");
    for (const issue of issues) lines.push(`  ${SEVERITY_MARKS[issue.severity]} ${issue.message}`);
  }

  const gpu = MACHINES[machine];
  lines.push(
    "",
    `Cloud estimate (assumes ${secondsPerFrame} s per frame until a test run measures it)`,
    `  ${estimate.machines} × ${gpu.instanceType} (${gpu.gpu}) · ${estimate.gpuHours.toFixed(2)} GPU-hours · ~$${estimate.costUsd.toFixed(2)} · ~${Math.ceil(estimate.wallMinutes)} min`,
  );
  return lines.join("\n");
}
