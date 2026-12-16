import { basename } from "node:path";

import { megabytes } from "../units.ts";
import type { LeftOut } from "./files.ts";
import type { ProjectCancel, ProjectFiles, ProjectPlan, ProjectRun, ProjectStart, ProjectStop, ProjectUpload } from "./projects.ts";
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
      `Its GPU machine is on, at $${run.usdPerHour.toFixed(2)}/hour prepaid${run.creditsPerHour ? ` or ${run.creditsPerHour} credits/hour on a plan` : ""}, and switches itself off after ${run.idleStopMinutes} minutes without a step. ` +
        `\`rendr project stop ${run.projectId}\` switches it off now.`,
    );
  }
  const printed = run.stdout?.trim() ? `\n\n${run.stdout.trimEnd()}` : "";
  // What rendr noticed, like files the scene uses that the machine doesn't have. An exec's output has them at its top.
  if (run.action !== "exec") lines.push(...(run.notes ?? []));
  if (!run.done) {
    const doing = run.from ? `is still uploading ${run.from} from this computer (${run.runId})` : `is still running ${run.action} (${run.runId})`;
    return [`Project ${run.projectId} ("${run.name}") ${doing}.`, ...lines, `Check again with \`rendr project status ${run.projectId}\`.`].join("\n");
  }
  if (!run.ok) return `Project ${run.projectId} ${run.action} failed: ${run.failure ?? "unknown error"}\n${lines.join("\n")}${printed}`;
  if (run.action === "exec") return `Project ${run.projectId}: the script ran and the scene was saved.\n${lines.join("\n")}${printed}`;
  if (run.action === "preview") return `Project ${run.projectId}: preview saved to ${run.image}\n${lines.join("\n")}`;
  if (run.action === "render") return `Project ${run.projectId}: the render is done.\n${lines.join("\n")}`;
  if (run.from) {
    return (
      `Project ${run.projectId} ("${run.name}") is ready: its scene is ${run.from}, uploaded from this computer with the files it uses. ` +
      `No GPU machine is on; the first exec, preview or render starts one.\n${lines.join("\n")}`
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
  const files = start.files;
  const lines = [
    `Project ${start.projectId} isn't ready yet: ${basename(start.file)} and the files it uses didn't finish uploading before this command's time ran out.`,
  ];
  const up = files.sent.length + files.unchanged.length;
  if (up) lines.push(`${up} of them ${up === 1 ? "is" : "are"} up.`);
  if (files.pending.length) lines.push(`${count(files.pending.length, "file")} (${megabytes(files.pendingBytes)}) to go, then the scene (${megabytes(start.bytes)}).`);
  lines.push(
    `Run \`rendr project init ${start.projectId} --from "${start.file}" --yes\` to carry on: it doesn't read the scene again, ` +
      "what went up isn't sent again, and a big file carries on from the parts that did.",
  );
  lines.push(...start.notes);
  return lines.join("\n");
}

export function formatProjectUpload(upload: ProjectUpload): string {
  const lines: string[] = [];
  if (upload.sent.length) {
    lines.push(`Uploaded ${count(upload.sent.length, "file")} (${megabytes(upload.sentBytes)}) to project ${upload.projectId}: ${names(upload.sent)}.`);
  }
  if (upload.unchanged.length) {
    const had = upload.unchanged.length;
    lines.push(`${count(had, "file")} the project already had, unchanged, ${had === 1 ? "wasn't" : "weren't"} sent again: ${names(upload.unchanged)}.`);
  }
  if (upload.left.length) lines.push(`Left out: ${leftOut(upload.left)}.`);
  if (upload.pending.length) {
    lines.push(
      `${count(upload.pending.length, "file")} (${megabytes(upload.pendingBytes)}) didn't go up before this command's time ran out: ${names(upload.pending)}. ` +
        "Run the same command again to send them. What went up isn't sent again, and a big file carries on from the parts that did.",
    );
  } else {
    lines.push(
      `Each step's Blender has the project's files around the scene, at these paths ${upload.sceneDir ? `from the top of the project's files (the scene is in ${upload.sceneDir}/)` : "beside it"}: ` +
        "a script links or appends them by their path relative to the scene's folder, like //chars/mia.blend.",
    );
  }
  return lines.join("\n");
}

export function formatProjectFiles(files: ProjectFiles): string {
  if (!files.files.length) return `Project ${files.projectId} has no uploaded files. \`rendr project upload ${files.projectId} <file|folder>\` adds them.`;
  const where = files.sceneDir ? `, from the top of its files; the scene is in ${files.sceneDir}/` : ", beside the scene";
  const total = files.files.reduce((sum, file) => sum + file.size, 0);
  const listed = files.files.map((file) => `  ${file.path}  (${megabytes(file.size)})`);
  return [`Project ${files.projectId} has ${count(files.files.length, "file")} (${megabytes(total)})${where}:`, ...listed].join("\n");
}

export function formatProjectRemoved(removed: { projectId: string; removed: string[] }): string {
  return `Took ${count(removed.removed.length, "file")} out of project ${removed.projectId}: ${names(removed.removed)}. Its machine deletes them at its next step.`;
}

/** Why files were left out, grouped. */
function leftOut(left: LeftOut[]): string {
  const groups = new Map<string, string[]>();
  for (const one of left) groups.set(one.why, [...(groups.get(one.why) ?? []), one.path]);
  return [...groups].map(([why, paths]) => `${names(paths)} (${why})`).join("; ");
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
