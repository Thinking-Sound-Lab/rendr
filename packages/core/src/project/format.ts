import { basename } from "node:path";

import { megabytes } from "./files.ts";
import type { ProjectCancel, ProjectPlan, ProjectRun, ProjectStart, ProjectStop, ProjectUpload } from "./projects.ts";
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
  // What rendr's side of Blender said about the scene, like files it uses that the machine doesn't have.
  const said = (run.stdout ?? "").split("\n").filter((line) => line.startsWith("rendr: "));
  if (run.action === "preview") return `Project ${run.projectId}: preview saved to ${run.image}\n${[...lines, ...said].join("\n")}`;
  if (run.action === "render") return `Project ${run.projectId}: the render is done.\n${[...lines, ...said].join("\n")}`;
  if (run.from) {
    return (
      `Project ${run.projectId} ("${run.name}") is ready: its scene is ${run.from}, uploaded from this computer. No GPU machine is on; the first ` +
      `exec, preview or render starts one.\n${lines.join("\n")}\nIf the scene uses other files (linked .blend files, textures), upload them with ` +
      `\`rendr project upload ${run.projectId} <the scene's folder>\`, so each step finds them at the same paths beside it.`
    );
  }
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

/** For init from a .blend whose upload didn't finish in time. A finished one is a run: formatProjectRun says it. */
export function formatProjectStart(start: ProjectStart): string {
  return (
    `Created project ${start.projectId}, but ${basename(start.file)} (${megabytes(start.bytes)}) didn't finish uploading before this command's time ran out. ` +
    `Run \`rendr project init ${start.projectId} --from "${start.file}" --yes\` to carry on: what went up isn't sent again.`
  );
}

export function formatProjectUpload(upload: ProjectUpload): string {
  const lines: string[] = [];
  if (upload.sent.length) {
    lines.push(`Uploaded ${count(upload.sent.length, "file")} (${megabytes(upload.sentBytes)}) to project ${upload.projectId}: ${names(upload.sent)}.`);
  }
  if (upload.unchanged.length) lines.push(`${count(upload.unchanged.length, "file")} the project already had, unchanged, weren't sent again: ${names(upload.unchanged)}.`);
  if (upload.left.length) lines.push(`Left out hidden files and Blender backups: ${names(upload.left)}.`);
  if (upload.pending.length) {
    lines.push(
      `${count(upload.pending.length, "file")} (${megabytes(upload.pendingBytes)}) didn't go up before this command's time ran out: ${names(upload.pending)}. ` +
        "Run the same command again to send them. What went up isn't sent again, and a big file carries on from the parts that did.",
    );
  } else {
    lines.push(
      "Each step's Blender finds the project's files beside the scene, at these paths: link or append them from //<path>, " +
        "and a scene that already uses them by those relative paths finds them as it is.",
    );
  }
  return lines.join("\n");
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** Up to 20 paths, then how many more. */
function names(paths: string[]): string {
  const shown = paths.slice(0, 20).join(", ");
  return paths.length > 20 ? `${shown} and ${paths.length - 20} more` : shown;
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
