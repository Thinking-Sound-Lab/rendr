import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError, errorText } from "../cloud/errors.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobStorage } from "../cloud/machine.ts";
import { launchTarget, machineOutcome, newId, startMachine, waitUntil } from "../cloud/one-machine.ts";
import { taskScript, type GpuTaskKind } from "./scripts.ts";

/**
 * Paths a GPU task runs when the image has them. The image rendr builds today does not: it has Blender,
 * not PyTorch, a model runner, or a LoRA trainer. The machine records that and shuts down.
 */
export const GPU_TASK_PROGRAMS = {
  model: "/opt/rendr/model-runner",
  lora: "/opt/rendr/lora-train",
} as const;

/**
 * The tasks rendr's image has a program for, so starting one can do something. cloud/bootstrap.sh installs
 * neither yet, so rendr refuses to start a machine that could only report that. When bootstrap.sh installs one,
 * record it on the image too: an image made before then still won't have it.
 */
export const GPU_TASKS_ON_IMAGE: readonly GpuTaskKind[] = [];

/** What rendr keeps about a model run or a LoRA train, in jobs/tasks/<id>/task.json. */
export interface GpuTaskRecord {
  id: string;
  kind: GpuTaskKind;
  createdAt: string;
  machineType: string;
  usdPerHour: number;
  imageId: string;
  machineId?: string;
  /** model run */
  model?: string;
  prompt?: string;
  /** LoRA train. `data` is a local path or an https address; the dataset is not uploaded. */
  name?: string;
  data?: string;
}

/** What a model or LoRA command would start. Nothing in the cloud is touched. */
export interface GpuTaskPlan {
  kind: GpuTaskKind;
  machineType: string;
  gpu: string;
  usdPerHour: number;
  /** The program the machine looks for. */
  program: string;
  /** False while the image has no such program: starting the task is refused. */
  offered: boolean;
  notes: string[];
}

/** What `cancel` did. */
export interface GpuTaskCancel {
  id: string;
  kind: GpuTaskKind;
  /** The machines it deleted. */
  machines: string[];
  /** The task had already finished, so there was nothing to stop. */
  alreadyDone: boolean;
}

export interface GpuTaskProgress {
  id: string;
  kind: GpuTaskKind;
  done: boolean;
  ok: boolean;
  failure?: string;
  machinesOn: number;
}

export interface GpuTasksDeps {
  machines: JobMachines;
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall" | "storageRoute">;
  storage: JobStorage;
  alarm: IdleAlarm;
}

export interface GpuTasksOptions {
  machineType: MachineType;
  idleStopMinutes: number;
  /** The tasks the image can run. Default: GPU_TASKS_ON_IMAGE. */
  onImage?: readonly GpuTaskKind[];
  pollMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 10_000;
const TASK_ID = /^t-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;

/**
 * Model runs and LoRA training, on a machine started from rendr's GPU image. The job is recorded and the
 * machine shuts itself down. Until the image contains the runner or the trainer, starting one is refused.
 */
export class GpuTasks {
  #deps: GpuTasksDeps;
  #options: GpuTasksOptions;
  #pollMs: number;
  #clock: Clock;

  constructor(deps: GpuTasksDeps, options: GpuTasksOptions) {
    this.#deps = deps;
    this.#options = options;
    this.#pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.#clock = options.clock ?? systemClock;
  }

  /** What running a model would cost. Starts nothing. `model` and `prompt` are checked here. */
  planModel(input: { model: string; prompt: string }): GpuTaskPlan {
    oneLine(input.model, "Model", 200);
    promptText(input.prompt);
    return this.#plan("model");
  }

  /** What training a LoRA would cost. Starts nothing. The dataset is checked, not uploaded. */
  planLora(input: { name: string; data: string }): GpuTaskPlan {
    oneLine(input.name, "LoRA name", 80);
    dataset(input.data);
    return this.#plan("lora");
  }

  /** Record a model run and start the GPU machine that would run it. */
  async startModel(input: { model: string; prompt: string }, onProgress: (message: string) => void = () => {}): Promise<string> {
    const model = oneLine(input.model, "Model", 200);
    const prompt = promptText(input.prompt);
    return this.#start("model", { model, prompt }, onProgress);
  }

  /** Record a LoRA train and start the GPU machine that would train it. The dataset stays where it is. */
  async startLora(input: { name: string; data: string }, onProgress: (message: string) => void = () => {}): Promise<string> {
    const name = oneLine(input.name, "LoRA name", 80);
    const data = dataset(input.data);
    return this.#start("lora", { name, data }, onProgress);
  }

  /** Read the task's result, checking again until it is done or `waitMs` runs out. */
  async follow(id: string, options: { waitMs?: number } = {}): Promise<GpuTaskProgress> {
    const task = await this.#task(id);
    const deadline = this.#clock.now() + (options.waitMs ?? 0);
    for (;;) {
      const progress = await this.#check(task);
      if (progress.done || !(await waitUntil(this.#clock, deadline, this.#pollMs))) return progress;
    }
  }

  /** Delete the task's machine and mark the task failed. */
  async cancel(id: string): Promise<GpuTaskCancel> {
    const { storage, machines, alarm } = this.#deps;
    const task = await this.#task(id);
    const live = await machines.list(task.id);
    for (const machine of live) {
      await machines.remove(machine.id);
      await alarm.remove(machine.id);
    }
    // Read after the machines are gone, so a status written just before is seen.
    const status = (await storage.read(`jobs/tasks/${task.id}/status`))?.trim();
    const alreadyDone = status === "done" || Boolean(status?.startsWith("failed"));
    if (!alreadyDone) await storage.write(`jobs/tasks/${task.id}/status`, "failed cancelled");
    if (task.machineId) await alarm.remove(task.machineId);
    return { id: task.id, kind: task.kind, machines: live.map((machine) => machine.id), alreadyDone };
  }

  /** Whether the image has the program for `kind`, so starting one can do something. */
  offers(kind: GpuTaskKind): boolean {
    return (this.#options.onImage ?? GPU_TASKS_ON_IMAGE).includes(kind);
  }

  #plan(kind: GpuTaskKind): GpuTaskPlan {
    const spec = MACHINES[this.#options.machineType];
    const program = GPU_TASK_PROGRAMS[kind];
    const offered = this.offers(kind);
    const rate = `${spec.instanceType} (${spec.gpu}, $${spec.onDemandUsdPerHour.toFixed(2)}/hour)`;
    const notes = offered
      ? [`Starts one ${rate} from rendr's GPU image, which runs ${program} and switches itself off.`]
      : [
          `rendr's GPU image doesn't include ${program} yet, so rendr won't start a ${rate} for this: it couldn't ${kind === "model" ? "run the model" : "train the LoRA"}.`,
          "--yes is refused until the image has that program. Nothing is started or charged.",
        ];
    return { kind, machineType: spec.instanceType, gpu: spec.gpu, usdPerHour: spec.onDemandUsdPerHour, program, offered, notes };
  }

  async #start(kind: GpuTaskKind, fields: Pick<GpuTaskRecord, "model" | "prompt" | "name" | "data">, onProgress: (message: string) => void): Promise<string> {
    if (!this.offers(kind)) {
      const what = kind === "model" ? "no model runner" : "no LoRA trainer";
      throw new CloudError("not-offered", `rendr's GPU image has ${what} yet (${GPU_TASK_PROGRAMS[kind]}), so rendr didn't start a machine. Nothing was charged.`);
    }
    const target = await launchTarget(this.#deps, this.#options.machineType);
    const id = newId(this.#clock, "t");
    const record: GpuTaskRecord = {
      id,
      kind,
      createdAt: new Date(this.#clock.now()).toISOString(),
      machineType: this.#options.machineType,
      usdPerHour: MACHINES[this.#options.machineType].onDemandUsdPerHour,
      imageId: target.imageId,
      ...fields,
    };
    const save = () => this.#deps.storage.write(`jobs/tasks/${id}/task.json`, JSON.stringify(record, null, 2));
    await save();
    onProgress(`Starting a ${record.machineType}`);
    try {
      record.machineId = await startMachine(this.#deps, {
        target,
        machineType: record.machineType,
        jobId: id,
        startupScript: taskScript({ taskUrl: `${target.address}/jobs/tasks/${id}`, kind }),
        idleStopMinutes: this.#options.idleStopMinutes,
      });
    } catch (error) {
      await this.#deps.storage.write(`jobs/tasks/${id}/status`, `failed its machine didn't start: ${errorText(error)}`.replace(/\s+/g, " ")).catch(() => {});
      throw error;
    }
    // The machine is running either way: a task is found by its tag, and an alarm left behind is pruned later.
    await save().catch(() => {});
    // Housekeeping for machines that have switched themselves off since; it doesn't matter if it fails.
    await this.#deps.alarm.prune().catch(() => {});
    onProgress(`Started ${record.machineId} for ${kind} job ${id}`);
    return id;
  }

  async #check(task: GpuTaskRecord): Promise<GpuTaskProgress> {
    const { storage, machines, alarm } = this.#deps;
    // Machines first: one that has gone wrote its last status before going, so the read below sees it.
    const live = (await machines.list(task.id)).filter((machine) => machine.state !== "stopping");
    const status = await storage.read(`jobs/tasks/${task.id}/status`);
    const age = this.#clock.now() - Date.parse(task.createdAt);
    const { done, ok, failure } = machineOutcome({ status, machineId: task.machineId, on: live.length > 0, age });
    if (done && task.machineId) await alarm.remove(task.machineId);
    return { id: task.id, kind: task.kind, done, ok, failure, machinesOn: live.length };
  }

  async #task(id: string): Promise<GpuTaskRecord> {
    if (!TASK_ID.test(id)) throw new CloudError("no-such-job", `"${id}" isn't a job id.`);
    const text = await this.#deps.storage.read(`jobs/tasks/${id}/task.json`);
    if (!text) throw new CloudError("no-such-job", `There's no model or LoRA job ${id}. Jobs are kept for 7 days.`);
    const task = JSON.parse(text) as GpuTaskRecord;
    if (task.id !== id || (task.kind !== "model" && task.kind !== "lora")) {
      throw new CloudError("no-such-job", `jobs/tasks/${id}/task.json doesn't describe job ${id}, so rendr won't use it.`);
    }
    return task;
  }
}

function oneLine(value: string, label: string, max: number): string {
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > max || /[\u0000-\u001f]/.test(cleaned)) {
    throw new CloudError("invalid", `${label} must be a single line of at most ${max} characters.`);
  }
  return cleaned;
}

function promptText(value: string): string {
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > 4_000 || cleaned.includes("\0")) {
    throw new CloudError("invalid", "The prompt must be non-empty text of at most 4000 characters.");
  }
  return cleaned;
}

/** A local file or folder that exists, or an https address. Returns what the job records. */
function dataset(value: string): string {
  const text = value.trim();
  if (text.startsWith("https://") && !/[\s\u0000]/.test(text)) return text;
  const path = resolve(text);
  const info = existsSync(path) ? statSync(path) : undefined;
  if (!info || (!info.isDirectory() && !info.isFile())) {
    throw new CloudError("invalid", `Can't find the LoRA dataset at ${path}. Pass a folder, a file, or an https address.`);
  }
  return path;
}
