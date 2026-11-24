import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobStorage, Placement } from "../cloud/machine.ts";
import { startMachine } from "../cloud/one-machine.ts";
import { taskScript, type GpuTaskKind } from "./scripts.ts";

/**
 * Paths a GPU task runs when the image has them. The image rendr builds today does not: it has Blender,
 * not PyTorch, a model runner, or a LoRA trainer. The machine records that and shuts down.
 */
export const GPU_TASK_PROGRAMS = {
  model: "/opt/rendr/model-runner",
  lora: "/opt/rendr/lora-train",
} as const;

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
  /** The program the machine looks for. It is not on the image yet. */
  program: string;
  notes: string[];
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
  pollMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 10_000;
const LISTING_GRACE_MS = 3 * 60_000;

/**
 * Model runs and LoRA training, on a machine started from rendr's GPU image. The job is recorded and the
 * machine shuts itself down. Until the image contains the runner or the trainer, the machine says so and
 * does not train anything.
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
      if (progress.done || this.#clock.now() >= deadline) return progress;
      await this.#clock.sleep(this.#pollMs);
    }
  }

  #plan(kind: GpuTaskKind): GpuTaskPlan {
    const spec = MACHINES[this.#options.machineType];
    const program = GPU_TASK_PROGRAMS[kind];
    const what = kind === "model" ? "run the model" : "train the LoRA";
    return {
      kind,
      machineType: spec.instanceType,
      gpu: spec.gpu,
      usdPerHour: spec.onDemandUsdPerHour,
      program,
      notes: [
        `Starts one ${spec.instanceType} (${spec.gpu}, $${spec.onDemandUsdPerHour.toFixed(2)}/hour) from rendr's GPU image.`,
        `The image does not include ${program} yet, so the machine records the job, reports that, and shuts itself down. That boot still costs a few minutes of GPU time.`,
        `Nothing is ${kind === "model" ? "generated" : "trained"} until the image contains a program that can ${what}.`,
      ],
    };
  }

  async #start(kind: GpuTaskKind, fields: Pick<GpuTaskRecord, "model" | "prompt" | "name" | "data">, onProgress: (message: string) => void): Promise<string> {
    const ready = await this.#ready();
    const id = this.#newId();
    const record: GpuTaskRecord = {
      id,
      kind,
      createdAt: new Date(this.#clock.now()).toISOString(),
      machineType: this.#options.machineType,
      usdPerHour: MACHINES[this.#options.machineType].onDemandUsdPerHour,
      imageId: ready.imageId,
      ...fields,
    };
    await this.#deps.storage.write(`jobs/tasks/${id}/task.json`, JSON.stringify(record, null, 2));
    const startupScript = taskScript({ taskUrl: `${ready.address}/jobs/tasks/${id}`, kind });
    onProgress(`Starting a ${record.machineType}`);
    record.machineId = await startMachine(this.#deps, {
      placements: ready.placements,
      machineType: record.machineType,
      imageId: ready.imageId,
      jobId: id,
      startupScript,
      idleStopMinutes: this.#options.idleStopMinutes,
    });
    await this.#deps.storage.write(`jobs/tasks/${id}/task.json`, JSON.stringify(record, null, 2));
    onProgress(`Started ${record.machineId} for ${kind} job ${id}`);
    return id;
  }

  async #ready(): Promise<{ address: string; imageId: string; placements: Placement[] }> {
    const [image] = await this.#deps.images.list();
    if (image?.state !== "ready") throw new CloudError("not-set-up", "There's no GPU image yet. Create it with `rendr gpu setup`.");
    const placements = await this.#deps.network.placements(this.#options.machineType);
    const networkId = placements[0]?.networkId;
    if (!networkId) throw new CloudError("not-offered", `AWS doesn't offer ${this.#options.machineType} in any zone of your default VPC.`);
    const address = await this.#deps.storage.prepare(await this.#deps.network.storageRoute(networkId));
    return { address, imageId: image.id, placements };
  }

  async #check(task: GpuTaskRecord): Promise<GpuTaskProgress> {
    const { storage, machines, alarm } = this.#deps;
    const [statusText, live] = await Promise.all([storage.read(`jobs/tasks/${task.id}/status`), machines.list(task.id)]);
    const on = live.filter((machine) => machine.state !== "stopping");
    const status = statusText?.trim();
    const age = this.#clock.now() - Date.parse(task.createdAt);
    let done = false;
    let ok = false;
    let failure: string | undefined;
    if (status === "done") {
      done = true;
      ok = true;
    } else if (status?.startsWith("failed")) {
      done = true;
      failure = status.slice("failed".length).trim() || "unknown error";
    } else if (!task.machineId) {
      done = true;
      failure = "its machine never started";
    } else if (on.length === 0 && age >= LISTING_GRACE_MS) {
      done = true;
      failure = "its machine switched itself off before it finished";
    }
    if (done && task.machineId) await alarm.remove(task.machineId);
    return { id: task.id, kind: task.kind, done, ok: done && ok, failure, machinesOn: on.length };
  }

  async #task(id: string): Promise<GpuTaskRecord> {
    if (!/^t-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/.test(id)) throw new CloudError("no-such-job", `"${id}" isn't a job id.`);
    const text = await this.#deps.storage.read(`jobs/tasks/${id}/task.json`);
    if (!text) throw new CloudError("no-such-job", `There's no model or LoRA job ${id}. Jobs are kept for 7 days.`);
    return JSON.parse(text) as GpuTaskRecord;
  }

  #newId(): string {
    const stamp = new Date(this.#clock.now()).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    return `t-${stamp}-${randomBytes(2).toString("hex")}`;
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
