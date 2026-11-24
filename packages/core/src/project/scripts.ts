import { startupScript } from "../cloud/startup-script.ts";

/* The values rendr fills into the scripts a project machine and a GPU task machine run. */

/** Plain https addresses only: the value goes into the script as it is. */
const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._-]+)+$/;

export type ProjectAction = "init" | "exec" | "preview" | "render";

/**
 * cloud/project-job.sh for a project's GPU machine. The machine reads each step from the project's folder, so
 * the script names only that folder: `projectUrl`, the address machines reach it at.
 */
export function projectScript(options: { projectUrl: string }): string {
  if (!SAFE_URL.test(options.projectUrl)) throw new Error(`Unsafe project address "${options.projectUrl}"`);
  return startupScript("project-job.sh", { PROJECT_URL: options.projectUrl });
}

export type GpuTaskKind = "model" | "lora";

/** cloud/gpu-task.sh for a model run or a LoRA train. The image does not ship either program yet. */
export function taskScript(options: { taskUrl: string; kind: GpuTaskKind }): string {
  if (!SAFE_URL.test(options.taskUrl)) throw new Error(`Unsafe task address "${options.taskUrl}"`);
  if (options.kind !== "model" && options.kind !== "lora") throw new Error(`Unknown task "${options.kind}"`);
  return startupScript("gpu-task.sh", { TASK_URL: options.taskUrl, KIND: options.kind });
}
