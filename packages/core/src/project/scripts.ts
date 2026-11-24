import { startupScript } from "../cloud/startup-script.ts";

/* The values rendr fills into the scripts a project machine and a GPU task machine run. */

/** Plain https addresses only: the value goes into the script as it is. */
const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._-]+)+$/;

export type ProjectAction = "init" | "exec" | "preview";

const ACTIONS: readonly ProjectAction[] = ["init", "exec", "preview"];

export interface ProjectScriptOptions {
  /** Address of the project's folder in storage, as the machine reaches it. */
  projectUrl: string;
  /** This run's id. Its files are runs/<run>/ under the project. */
  run: string;
  action: ProjectAction;
  /** Preview only. Empty means the scene's current frame. */
  frame?: number;
}

/** cloud/project-job.sh for one step of a cloud project. */
export function projectScript(options: ProjectScriptOptions): string {
  if (!SAFE_URL.test(options.projectUrl)) throw new Error(`Unsafe project address "${options.projectUrl}"`);
  if (!/^r-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/.test(options.run)) throw new Error(`Unsafe run id "${options.run}"`);
  if (!ACTIONS.includes(options.action)) throw new Error(`Unknown project action "${options.action}"`);
  const frame = options.frame;
  if (frame !== undefined && (!Number.isInteger(frame) || frame < 0 || frame > 1_000_000)) {
    throw new Error(`Frame must be a whole number from 0 to 1000000, not ${frame}`);
  }
  return startupScript("project-job.sh", {
    PROJECT_URL: options.projectUrl,
    RUN: options.run,
    ACTION: options.action,
    FRAME: frame === undefined ? "" : String(frame),
  });
}

export type GpuTaskKind = "model" | "lora";

/** cloud/gpu-task.sh for a model run or a LoRA train. The GPU image runs the program and shuts itself down. */
export function taskScript(options: { taskUrl: string; kind: GpuTaskKind }): string {
  if (!SAFE_URL.test(options.taskUrl)) throw new Error(`Unsafe task address "${options.taskUrl}"`);
  if (options.kind !== "model" && options.kind !== "lora") throw new Error(`Unknown task "${options.kind}"`);
  return startupScript("gpu-task.sh", { TASK_URL: options.taskUrl, KIND: options.kind });
}
