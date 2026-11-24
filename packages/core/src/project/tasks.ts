import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";

import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobStorage, Placement } from "../cloud/machine.ts";
import { startMachine } from "../cloud/one-machine.ts";
import { taskScript, type GpuTaskKind } from "./scripts.ts";

/**
 * Paths a GPU task runs. `rendr gpu setup` installs them on the image, next to Blender.
 * An image built before that still makes the machine record that the program is missing and shut down.
 */
export const GPU_TASK_PROGRAMS = {
  model: "/opt/rendr/model-runner",
  lora: "/opt/rendr/lora-train",
} as const;

/** Where a finished job leaves its result, under jobs/tasks/<id>/. The programs write these. */
export const GPU_TASK_OUTPUT = {
  /** The picture a model run uploads. */
  model: "output.png",
  /** Directory a LoRA train uploads its adapter into. */
  lora: "weights/",
} as const;

/**
 * The LoRA trainer fine-tunes this public text-to-image model. The trainer reads the same id from the task.
 * A short run: enough to exercise the adapter, not a long kohya training.
 */
export const LORA_BASE_MODEL = "stable-diffusion-v1-5/stable-diffusion-v1-5";
export const LORA_TRAIN_STEPS = 400;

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
  /** LoRA train. `data` is the local path or https address the user passed. */
  name?: string;
  data?: string;
  /** LoRA train. The base model and how many steps the trainer runs. */
  base?: string;
  steps?: number;
  /**
   * LoRA train, when `data` is on this computer. Paths under the task folder (`dataset/a.png`) that rendr
   * uploaded before the machine started. Absent when `data` is an https address: the machine fetches that.
   */
  datasetFiles?: string[];
}

/** What a model or LoRA command would start. Nothing in the cloud is touched. */
export interface GpuTaskPlan {
  kind: GpuTaskKind;
  machineType: string;
  gpu: string;
  usdPerHour: number;
  /** The program the machine runs. Setup installs it on the GPU image. */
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
  /** Storage keys written for a finished job: the image, or the weight files. */
  outputs?: string[];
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
 * Model runs and LoRA training, on a machine started from rendr's GPU image. The job is recorded, the
 * machine runs the program and writes the result back to the same job folder, then shuts itself down.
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

  /** Record a model run and start the GPU machine that runs it. */
  async startModel(input: { model: string; prompt: string }, onProgress: (message: string) => void = () => {}): Promise<string> {
    const model = oneLine(input.model, "Model", 200);
    const prompt = promptText(input.prompt);
    return this.#start("model", { model, prompt }, onProgress);
  }

  /** Record a LoRA train, upload a local dataset, and start the GPU machine that trains it. */
  async startLora(input: { name: string; data: string }, onProgress: (message: string) => void = () => {}): Promise<string> {
    const name = oneLine(input.name, "LoRA name", 80);
    const data = dataset(input.data);
    return this.#start("lora", { name, data, base: LORA_BASE_MODEL, steps: LORA_TRAIN_STEPS }, onProgress);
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
    const rate = `$${spec.onDemandUsdPerHour.toFixed(2)}/hour`;
    const notes = [
      `Starts one ${spec.instanceType} (${spec.gpu}, ${rate}) from rendr's GPU image, which includes ${program}.`,
      kind === "model"
        ? "It runs that program with the model and prompt, writes output.png on the job, and shuts itself down."
        : `The dataset is uploaded to the job first (an https address is fetched by the machine). It fine-tunes ${LORA_BASE_MODEL} for ${LORA_TRAIN_STEPS} steps, writes the weights under weights/, and shuts itself down.`,
    ];
    return { kind, machineType: spec.instanceType, gpu: spec.gpu, usdPerHour: spec.onDemandUsdPerHour, program, notes };
  }

  async #start(
    kind: GpuTaskKind,
    fields: Pick<GpuTaskRecord, "model" | "prompt" | "name" | "data" | "base" | "steps">,
    onProgress: (message: string) => void,
  ): Promise<string> {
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
    if (kind === "lora" && record.data && !record.data.startsWith("https://")) {
      record.datasetFiles = await this.#uploadDataset(id, record.data, onProgress);
    }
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
    const prefix = `jobs/tasks/${task.id}/`;
    const outputPrefix = task.kind === "model" ? `${prefix}${GPU_TASK_OUTPUT.model}` : `${prefix}${GPU_TASK_OUTPUT.lora}`;
    const [statusText, live, listed] = await Promise.all([
      storage.read(`${prefix}status`),
      machines.list(task.id),
      storage.list(outputPrefix),
    ]);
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
    const outputs = listed.filter((file) => file.key === outputPrefix || file.key.startsWith(outputPrefix)).map((file) => file.key);
    if (done && ok && outputs.length === 0) {
      ok = false;
      failure = task.kind === "model" ? "the image is missing from storage" : "the trained weights are missing from storage";
    }
    if (done && task.machineId) await alarm.remove(task.machineId);
    const progress: GpuTaskProgress = { id: task.id, kind: task.kind, done, ok: done && ok, failure, machinesOn: on.length };
    if (progress.ok) progress.outputs = outputs;
    return progress;
  }

  /** Uploads a local dataset and returns the keys under the task folder. An https dataset is not uploaded. */
  async #uploadDataset(id: string, data: string, onProgress: (message: string) => void): Promise<string[]> {
    const files = collectDataset(data);
    onProgress(`Uploading the dataset (${files.length} ${files.length === 1 ? "file" : "files"})`);
    const keys: string[] = [];
    for (const file of files) {
      const key = `dataset/${file.name}`;
      await this.#deps.storage.upload(`jobs/tasks/${id}/${key}`, file.path);
      keys.push(key);
    }
    return keys;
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
  collectDataset(path);
  return path;
}

const MAX_DATASET_FILES = 2_000;
const MAX_DATASET_BYTES = 2 * 1024 * 1024 * 1024;
const IMAGE_EXT = /\.(png|jpe?g|webp|bmp)$/i;

interface DatasetFile {
  path: string;
  /** Posix path under dataset/, with no leading slash. */
  name: string;
}

/** Files rendr will upload. Checks the set before a machine is started, and again at upload. */
function collectDataset(data: string): DatasetFile[] {
  const info = statSync(data);
  if (info.isFile() && info.size > MAX_DATASET_BYTES) {
    throw new CloudError("invalid", "The LoRA dataset is larger than rendr uploads (2 GB).");
  }
  const files: DatasetFile[] = info.isFile() ? [{ path: data, name: safeName(basename(data)) }] : walkDataset(data);
  if (files.length === 0) throw new CloudError("invalid", `The LoRA dataset at ${data} has no files.`);
  if (!files.some((file) => IMAGE_EXT.test(file.name) || file.name.toLowerCase().endsWith(".zip"))) {
    throw new CloudError("invalid", "The LoRA dataset needs images (.png, .jpg, .webp, .bmp) or a .zip of them.");
  }
  return files;
}

function walkDataset(root: string): DatasetFile[] {
  const files: DatasetFile[] = [];
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "__MACOSX") continue;
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.isFile()) continue;
      bytes += statSync(path).size;
      if (files.length >= MAX_DATASET_FILES || bytes > MAX_DATASET_BYTES) {
        throw new CloudError("invalid", `The LoRA dataset is larger than rendr uploads (${MAX_DATASET_FILES} files or 2 GB).`);
      }
      const name = relative(root, path).split(sep).join("/");
      files.push({ path, name: safeName(name) });
    }
  };
  walk(root);
  files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return files;
}

function safeName(name: string): string {
  if (!name || name.split("/").some((part) => !part || part === "." || part === "..") || /[\u0000-\u001f]/.test(name)) {
    throw new CloudError("invalid", `The LoRA dataset has a file rendr won't upload (${name}). Rename it and try again.`);
  }
  return name;
}
