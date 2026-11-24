import type { ProjectPlan, ProjectRun } from "./projects.ts";
import type { GpuTaskPlan, GpuTaskProgress } from "./tasks.ts";

/* Plain-text summaries of cloud projects and GPU tasks, shared by the CLI and the MCP tools. */

export function formatProjectPlan(plan: ProjectPlan): string {
  return `${plan.notes.join(" ")}\n\nNothing has been started. Add --yes to ${plan.action === "init" ? "create the project" : plan.action === "exec" ? "run the script" : "render the preview"}.`;
}

export function formatProjectRun(run: ProjectRun): string {
  const scene = `The project's one scene is ${run.sceneKey}${run.sceneReady ? "" : " (not saved yet)"}.`;
  if (!run.done) {
    return [`Project ${run.projectId} ("${run.name}") is still running ${run.action} (${run.runId}).`, scene, `Check again with \`rendr project status ${run.projectId}\`.`].join("\n");
  }
  if (!run.ok) {
    const printed = run.stdout?.trim() ? `\n\n${run.stdout.trimEnd()}` : "";
    return `Project ${run.projectId} ${run.action} failed: ${run.failure ?? "unknown error"}\n${scene}${printed}`;
  }
  if (run.action === "exec") {
    const printed = run.stdout?.trim() ? `\n\n${run.stdout.trimEnd()}` : "";
    return `Project ${run.projectId}: the script ran and the scene was saved.\n${scene}${printed}`;
  }
  if (run.action === "preview") return `Project ${run.projectId}: preview saved to ${run.image}\n${scene}`;
  return `Project ${run.projectId} ("${run.name}") is ready.\n${scene}`;
}

export function formatGpuTaskPlan(plan: GpuTaskPlan): string {
  return `${plan.notes.join("\n")}\n\nNothing has been started. Add --yes to start the machine.`;
}

export function formatGpuTask(task: GpuTaskProgress): string {
  const command = task.kind === "model" ? "model" : "lora";
  if (!task.done) return `Job ${task.id} (${task.kind}) is still running. Check again with \`rendr ${command} status ${task.id}\`.`;
  if (!task.ok) return `Job ${task.id} (${task.kind}) failed: ${task.failure ?? "unknown error"}`;
  const where = task.kind === "model" ? "The image is output.png on the job." : "The trained weights are under weights/ on the job.";
  const marker = `jobs/tasks/${task.id}/`;
  const files = (task.outputs ?? []).map((key) => (key.startsWith(marker) ? key.slice(marker.length) : key)).join("\n");
  return [`Job ${task.id} (${task.kind}) finished. ${where}`, files].filter(Boolean).join("\n");
}
