import type { ProjectCancel, ProjectPlan, ProjectRun, ProjectStop } from "./projects.ts";
import type { GpuTaskCancel, GpuTaskPlan, GpuTaskProgress } from "./tasks.ts";

/* Plain-text summaries of cloud projects and GPU tasks, shared by the CLI and the MCP tools. */

const PLAN_ACTIONS = { init: "create the project", exec: "run the script", preview: "render the preview", render: "render the frames" } as const;

export function formatProjectPlan(plan: ProjectPlan): string {
  return `${plan.notes.join(" ")}\n\nNothing has been started. Add --yes to ${PLAN_ACTIONS[plan.action]}.`;
}

export function formatProjectRun(run: ProjectRun): string {
  const lines = [`The project's one scene is ${run.sceneKey}${run.sceneReady ? "" : " (not saved yet)"}.`];
  if (run.render) lines.push(...renderLines(run));
  if (run.machinesOn > 0) {
    lines.push(
      `Its GPU machine is on, at $${run.usdPerHour.toFixed(2)}/hour, and switches itself off after ${run.idleStopMinutes} minutes without a step. ` +
        `\`rendr project stop ${run.projectId}\` switches it off now.`,
    );
  }
  const printed = run.stdout?.trim() ? `\n\n${run.stdout.trimEnd()}` : "";
  if (!run.done) {
    return [`Project ${run.projectId} ("${run.name}") is still running ${run.action} (${run.runId}).`, ...lines, `Check again with \`rendr project status ${run.projectId}\`.`].join("\n");
  }
  if (!run.ok) return `Project ${run.projectId} ${run.action} failed: ${run.failure ?? "unknown error"}\n${lines.join("\n")}${printed}`;
  if (run.action === "exec") return `Project ${run.projectId}: the script ran and the scene was saved.\n${lines.join("\n")}${printed}`;
  if (run.action === "preview") return `Project ${run.projectId}: preview saved to ${run.image}\n${lines.join("\n")}`;
  if (run.action === "render") return `Project ${run.projectId}: the render is done.\n${lines.join("\n")}`;
  return `Project ${run.projectId} ("${run.name}") is ready.\n${lines.join("\n")}`;
}

function renderLines(run: ProjectRun): string[] {
  const render = run.render!;
  const total = render.framesTotal === undefined ? "" : ` of ${render.framesTotal}`;
  const lines = [`${render.framesRendered}${total} frames rendered.`];
  if (render.videoFile) lines.push(`Video saved to ${render.videoFile}`);
  else if (render.video && !render.videoFailure) lines.push(run.done ? "" : "The video is made once every frame is rendered, and downloads then.");
  if (render.videoFailure) lines.push(`The video wasn't made (${render.videoFailure}), so the frames download instead.`);
  if (render.framesDownloaded > 0) lines.push(`${render.framesDownloaded} frames in ${render.outDir}`);
  if (render.downloadsPending) {
    lines.push(`More is ready to download: run \`rendr project status ${run.projectId} --run ${run.runId} --out "${render.outDir}"\` again for the rest.`);
  }
  return lines.filter(Boolean);
}

export function formatProjectCancel(cancel: ProjectCancel): string {
  if (cancel.alreadyDone) {
    const deleted = cancel.machines.length ? ` rendr had deleted its machine (${cancel.machines.join(", ")}) by then; the next step starts another.` : " Nothing was running.";
    return `Project ${cancel.projectId}'s ${cancel.action} (${cancel.runId}) had already finished.${deleted}`;
  }
  const deleted = cancel.machines.length ? ` It didn't stop when asked, so rendr deleted its machine (${cancel.machines.join(", ")}).` : "";
  return `Project ${cancel.projectId}'s ${cancel.action} (${cancel.runId}) is cancelled, and the project is free for its next step.${deleted} The scene is as the last finished step saved it.`;
}

export function formatProjectStop(stop: ProjectStop): string {
  const cancelled = stop.cancelledRun ? ` Its run ${stop.cancelledRun} was cancelled.` : "";
  if (!stop.machines.length) return `Project ${stop.projectId}'s GPU machine was already off.${cancelled}`;
  return `Switched off project ${stop.projectId}'s GPU machine (${stop.machines.join(", ")}). The scene is kept, and the next step starts a new machine.${cancelled}`;
}

export function formatGpuTaskPlan(plan: GpuTaskPlan): string {
  if (!plan.offered) return plan.notes.join("\n");
  return `${plan.notes.join("\n")}\n\nNothing has been started. Add --yes to start the machine.`;
}

export function formatGpuTaskCancel(cancel: GpuTaskCancel): string {
  if (cancel.alreadyDone) return `Job ${cancel.id} (${cancel.kind}) had already finished. Nothing was running.`;
  const deleted = cancel.machines.length ? `Deleted ${cancel.machines.join(", ")}. ` : "";
  return `${deleted}Job ${cancel.id} (${cancel.kind}) is cancelled.`;
}

export function formatGpuTask(task: GpuTaskProgress): string {
  if (!task.done) return `Job ${task.id} (${task.kind}) is still running. Check again with \`rendr ${task.kind === "model" ? "model" : "lora"} status ${task.id}\`.`;
  if (!task.ok) return `Job ${task.id} (${task.kind}) failed: ${task.failure ?? "unknown error"}`;
  return `Job ${task.id} (${task.kind}) finished.`;
}
