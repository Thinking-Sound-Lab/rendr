import { readFileSync, writeFileSync } from "node:fs";

import {
  CloudError,
  IMAGE_VERSION,
  type BaseImage,
  type Clock,
  type DefaultNetwork,
  type GpuImage,
  type IdleAlarm,
  type ImageCatalog,
  type ImageStore,
  type JobLaunch,
  type JobMachines,
  type JobMachineSnapshot,
  type JobStorage,
  type MachineSnapshot,
  type MeasuredTimes,
  type RenderTimes,
  type Placement,
  type RenderLaunch,
  type RenderMachines,
  type SetupLaunch,
  type SetupMachines,
  type SetupMachineSnapshot,
  type SetupState,
  type ScenePacker,
  type SceneReader,
  type SceneReport,
  type StoredFile,
} from "@rendr/core";

/** A clock whose sleeps return at once and move time forward. Its timeouts abort when time moves past them. */
export class FakeClock implements Clock {
  #time = Date.parse("2026-11-18T10:00:00Z");
  #timers: Array<{ at: number; stop: AbortController }> = [];

  get time(): number {
    return this.#time;
  }

  set time(value: number) {
    this.#time = value;
    for (const timer of this.#timers.filter((one) => one.at <= value)) timer.stop.abort(new DOMException("The deadline passed", "TimeoutError"));
    this.#timers = this.#timers.filter((one) => one.at > value);
  }

  now(): number {
    return this.#time;
  }

  async sleep(ms: number): Promise<void> {
    this.time += ms;
  }

  timeout(ms: number): AbortSignal {
    const stop = new AbortController();
    this.#timers.push({ at: this.#time + Math.max(0, ms), stop });
    this.time = this.#time; // A timeout of 0 has already passed.
    return stop.signal;
  }
}

/** GPU machines that finish starting, or disappear after being removed, after `settleAfter` lists. */
export class FakeRenderMachines implements RenderMachines {
  machines: MachineSnapshot[] = [];
  launched: RenderLaunch[] = [];
  calls: string[] = [];
  settleAfter = 2;
  /** Subnets that have no free machines. */
  full = new Set<string>();
  #lists = 0;
  #clock: FakeClock;

  constructor(clock: FakeClock) {
    this.#clock = clock;
  }

  async list(): Promise<MachineSnapshot[]> {
    if (++this.#lists > this.settleAfter) {
      this.#lists = 0;
      this.machines = this.machines
        .filter((machine) => machine.state !== "stopping")
        .map((machine) => (machine.state === "starting" ? { ...machine, state: "running" } : machine));
    }
    return this.machines.map((machine) => ({ ...machine }));
  }

  async launch(spec: RenderLaunch): Promise<string> {
    if (this.full.has(spec.subnetId)) throw new CloudError("no-capacity", "No free machines in this zone.");
    const id = `i-gpu-${this.launched.push(spec)}`;
    this.machines.unshift({ id, type: spec.machineType, state: "starting", startedAt: new Date(this.#clock.now()) });
    this.#lists = 0;
    return id;
  }

  async remove(id: string): Promise<void> {
    this.calls.push(`remove ${id}`);
    this.machines = this.machines.map((machine) => (machine.id === id ? { ...machine, state: "stopping", startedAt: undefined } : machine));
    this.#lists = 0;
  }
}

/** The machine being set up. It switches itself off once `bootLogs` run out, unless `hang` is set. */
export class FakeSetupMachines implements SetupMachines {
  machine: SetupMachineSnapshot | undefined;
  checked: SetupLaunch[] = [];
  launched: SetupLaunch[] = [];
  marks: SetupState[] = [];
  removed: string[] = [];
  /** Console output returned by successive bootLog calls; the last one repeats. */
  bootLogs: string[] = [];
  hang = false;
  /** Zones (subnet ids) with no free machines: a launch there fails as AWS's would. */
  fullSubnets = new Set<string>();

  async find(): Promise<SetupMachineSnapshot | undefined> {
    return this.machine && { ...this.machine };
  }

  async check(spec: SetupLaunch): Promise<void> {
    this.checked.push(spec);
  }

  async launch(spec: SetupLaunch): Promise<string> {
    if (this.fullSubnets.has(spec.subnetId)) throw new CloudError("no-capacity", "AWS has no free GPU machines of this type in this zone right now.");
    this.launched.push(spec);
    this.machine = { id: "i-setup", type: spec.machineType, state: "running", setup: "in-progress" };
    return "i-setup";
  }

  async bootLog(): Promise<string> {
    const log = this.bootLogs.length > 1 ? this.bootLogs.shift()! : (this.bootLogs[0] ?? "");
    if (this.machine && !this.hang && this.bootLogs.length <= 1) this.machine = { ...this.machine, state: "stopped" };
    return log;
  }

  async markSetup(_id: string, state: SetupState): Promise<void> {
    this.marks.push(state);
    if (this.machine) this.machine = { ...this.machine, setup: state };
  }

  async remove(id: string): Promise<void> {
    this.removed.push(id);
    this.machine = undefined;
  }
}

/** Saved images. A new one is "pending" for `readyAfter` lists, then becomes `savesAs`. */
export class FakeImages implements ImageStore {
  images: GpuImage[] = [];
  captured: Array<[machineId: string, name: string]> = [];
  removed: string[] = [];
  readyAfter = 2;
  savesAs: GpuImage["state"] = "ready";
  #lists = 0;

  async list(): Promise<GpuImage[]> {
    if (++this.#lists > this.readyAfter) {
      this.images = this.images.map((image) => (image.state === "pending" ? { ...image, state: this.savesAs } : image));
    }
    return this.images.map((image) => ({ ...image }));
  }

  async capture(machineId: string, name: string): Promise<string> {
    const existing = this.images.find((image) => image.name === name);
    if (existing) return existing.id;
    this.captured.push([machineId, name]);
    this.images.unshift({ id: "ami-new", name, state: "pending", version: IMAGE_VERSION });
    this.#lists = 0;
    return "ami-new";
  }

  async remove(id: string): Promise<void> {
    this.removed.push(id);
    this.images = this.images.filter((image) => image.id !== id);
  }
}

export const PLACEMENTS: Placement[] = [
  { networkId: "vpc-1", subnetId: "subnet-a", zone: "us-east-1a" },
  { networkId: "vpc-1", subnetId: "subnet-b", zone: "us-east-1b" },
];
export const BASE_IMAGE: BaseImage = { id: "ami-base", name: "Deep Learning Base", rootDevice: "/dev/sda1", rootDiskGb: 75 };

export class FakeNetwork implements DefaultNetwork {
  firewall: string | undefined;
  created: string[] = [];

  async placements(): Promise<Placement[]> {
    return PLACEMENTS;
  }

  async findFirewall(): Promise<string | undefined> {
    return this.firewall;
  }

  async createFirewall(networkId: string): Promise<string> {
    this.created.push(networkId);
    this.firewall = "sg-new";
    return this.firewall;
  }

  async storageRoute(): Promise<string> {
    return "vpce-1";
  }
}

/** Job machines that stay on until a test removes them or sets `machines` itself. */
export class FakeJobMachines implements JobMachines {
  machines: JobMachineSnapshot[] = [];
  launched: JobLaunch[] = [];
  removed: string[] = [];
  /** How many more machines AWS has free. Past that, every zone is full. */
  free = Infinity;
  /** How many more machines rendr's server starts for this account. Past that, its vCPU limit refuses them. */
  allowed = Infinity;
  /** Machines the server can't delete (it can't find them). */
  undeletable = new Set<string>();

  async list(jobId?: string): Promise<JobMachineSnapshot[]> {
    return this.machines.filter((machine) => !jobId || machine.jobId === jobId).map((machine) => ({ ...machine }));
  }

  async launch(spec: JobLaunch): Promise<string> {
    if (this.allowed-- <= 0) throw new CloudError("quota", "rendr runs up to 16 vCPUs of machines for one account at a time.");
    if (this.free <= 0) throw new CloudError("no-capacity", "No free machines in this zone.");
    this.free--;
    const id = `i-job-${this.launched.push(spec)}`;
    this.machines.push({ id, type: spec.machineType, state: "starting", jobId: spec.jobId });
    return id;
  }

  async remove(id: string): Promise<void> {
    if (this.undeletable.has(id)) throw new CloudError("not-found", `You have no machine ${id}.`);
    this.removed.push(id);
    this.machines = this.machines.filter((machine) => machine.id !== id);
  }
}

/** Measured frame times, in memory. */
export class FakeTimes implements RenderTimes {
  saved = new Map<string, MeasuredTimes>();

  get(key: string): MeasuredTimes | undefined {
    return this.saved.get(key);
  }

  record(key: string, times: MeasuredTimes): void {
    this.saved.set(key, times);
  }
}

/** Storage in memory. Uploads read the local file, downloads write one. Each write is a second after the last. */
export class FakeStorage implements JobStorage {
  files = new Map<string, Buffer>();
  modified = new Map<string, Date>();
  routes: string[] = [];
  #writes = 0;

  #wrote(key: string): void {
    this.modified.set(key, new Date(Date.parse("2026-11-18T10:00:00Z") + ++this.#writes * 1000));
  }

  async prepare(routeId: string): Promise<string> {
    this.routes.push(routeId);
    return "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com";
  }

  async upload(key: string, file: string, options: { signal?: AbortSignal } = {}): Promise<void> {
    options.signal?.throwIfAborted();
    this.files.set(key, readFileSync(file));
    this.#wrote(key);
  }

  async write(key: string, text: string): Promise<void> {
    this.files.set(key, Buffer.from(text));
    this.#wrote(key);
  }

  async read(key: string): Promise<string | undefined> {
    return this.files.get(key)?.toString("utf8");
  }

  /** A file's version is its contents, so any write that changes it changes the version. */
  async readVersioned(key: string): Promise<{ text: string; version: string; modified?: Date } | undefined> {
    const text = await this.read(key);
    if (text === undefined) return undefined;
    const modified = this.modified.get(key);
    return modified ? { text, version: text, modified } : { text, version: text };
  }

  /** No await between the check and the write: like storage's own, they are one step. */
  async writeIf(key: string, text: string, version: string | undefined): Promise<boolean> {
    if (this.files.get(key)?.toString("utf8") !== version) return false;
    this.files.set(key, Buffer.from(text));
    this.#wrote(key);
    return true;
  }

  async list(prefix: string): Promise<StoredFile[]> {
    return [...this.files].filter(([key]) => key.startsWith(prefix)).map(([key, data]) => ({ key, size: data.length, modified: this.modified.get(key)! }));
  }

  async remove(keys: string[]): Promise<void> {
    for (const key of keys) {
      this.files.delete(key);
      this.modified.delete(key);
    }
  }

  async download(key: string, file: string, options: { signal?: AbortSignal } = {}): Promise<void> {
    options.signal?.throwIfAborted();
    writeFileSync(file, this.files.get(key)!);
  }
}

/** A scene report, as inspect_scene.py prints one, for `file`. */
export function sceneReport(file: string, overrides: Partial<SceneReport> = {}): SceneReport {
  return {
    file,
    fileSizeBytes: 1000,
    blenderVersion: "5.2.2",
    savedWithVersion: "5.2",
    scene: "Scene",
    engine: "CYCLES",
    frameStart: 1,
    frameEnd: 48,
    frameStep: 1,
    fps: 24,
    resolution: { x: 1920, y: 1080, percentage: 100 },
    samples: 128,
    cyclesDevice: "GPU",
    hasCamera: true,
    outputFormat: "PNG",
    video: null,
    usesSequencer: false,
    hasAudio: false,
    objectCount: 1,
    externalFiles: [],
    simulations: [],
    notes: [],
    ...overrides,
  };
}

/** Reads scenes from the reports a test gives it (an empty one otherwise). Relinking copies the scene and keeps the paths. */
export class FakeScenes implements SceneReader {
  reports = new Map<string, SceneReport>();
  inspected: string[] = [];
  relinked: Array<{ file: string; out: string; paths: Record<string, string> }> = [];

  async inspect(file: string): Promise<SceneReport> {
    this.inspected.push(file);
    return this.reports.get(file) ?? sceneReport(file);
  }

  async relink(file: string, out: string, paths: Record<string, string>): Promise<void> {
    this.relinked.push({ file, out, paths });
    writeFileSync(out, Buffer.concat([readFileSync(file), Buffer.from(`\nrelinked ${JSON.stringify(paths)}`)]));
  }
}

/** "Packs" by copying the scene. */
export class FakePacker implements ScenePacker {
  packed: string[] = [];

  async pack(blendFile: string, outFile: string): Promise<string[]> {
    this.packed.push(blendFile);
    writeFileSync(outFile, readFileSync(blendFile));
    return [];
  }
}

export class FakeBaseImages implements ImageCatalog {
  async baseImage(): Promise<BaseImage> {
    return BASE_IMAGE;
  }
}

export class FakeAlarm implements IdleAlarm {
  ensured: Array<[string, number, string]> = [];
  removed: string[] = [];
  pruned = 0;
  fail = false;

  async ensure(machineId: string, idleMinutes: number, then: "stop" | "remove"): Promise<void> {
    if (this.fail) throw new Error("not allowed to create alarms");
    this.ensured.push([machineId, idleMinutes, then]);
  }

  async remove(machineId: string): Promise<void> {
    this.removed.push(machineId);
  }

  async prune(): Promise<void> {
    this.pruned++;
  }
}
