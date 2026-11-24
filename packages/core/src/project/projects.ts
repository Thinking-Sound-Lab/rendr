import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { SCENE_MACHINE } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobStorage, Placement } from "../cloud/machine.ts";
import { startMachine } from "../cloud/one-machine.ts";
import { projectScript, type ProjectAction } from "./scripts.ts";

/** What rendr keeps about a cloud project, in projects/<id>/project.json. The scene is scene.blend beside it. */
export interface ProjectRecord {
  id: string;
  name: string;
  createdAt: string;
  /** The one scene, relative to the project folder. */
  scene: "scene.blend";
  machineType: string;
  usdPerHour: number;
  /** The run status follows when none is named. */
  latestRun?: string;
}

/** One init, exec or preview, in projects/<id>/runs/<run>/run.json. */
export interface RunRecord {
  id: string;
  projectId: string;
  action: ProjectAction;
  createdAt: string;
  machineType: string;
  machineId?: string;
  /** Set for a preview of one frame. Absent means the scene's current frame. */
  frame?: number;
}

/** What a project command would start. Nothing in the cloud is touched. */
export interface ProjectPlan {
  action: ProjectAction;
  machineType: string;
  usdPerHour: number;
  /** The machine boots rendr's GPU image, which has Blender, on the CPU type above. */
  image: "gpu";
  notes: string[];
}

/** Where a run got to. `sceneKey` is the project's one .blend, present or not. */
export interface ProjectRun {
  projectId: string;
  name: string;
  runId: string;
  action: ProjectAction;
  done: boolean;
  ok: boolean;
  sceneKey: string;
  /** True once a machine has saved the scene. */
  sceneReady: boolean;
  stdout?: string;
  /** Local path of the preview, once it has been downloaded. */
  image?: string;
  failure?: string;
  machinesOn: number;
}

export interface CloudProjectsDeps {
  machines: JobMachines;
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall" | "storageRoute">;
  storage: JobStorage;
  alarm: IdleAlarm;
}

export interface CloudProjectsOptions {
  machineType?: string;
  usdPerHour?: number;
  idleStopMinutes: number;
  pollMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 10_000;
/** A machine the cloud doesn't list yet may just be new. After this long, a missing machine has gone. */
const LISTING_GRACE_MS = 3 * 60_000;
const MAX_SCRIPT_CHARS = 1_000_000;

/**
 * A cloud project is one .blend in job storage. init, exec and preview each start a cheap CPU machine from
 * rendr's image (Blender is already on it), which does that one step and switches itself off. Final renders,
 * models and LoRA training use the GPU machines, not these.
 */
export class CloudProjects {
  #deps: CloudProjectsDeps;
  #options: CloudProjectsOptions;
  #machineType: string;
  #usdPerHour: number;
  #pollMs: number;
  #clock: Clock;

  constructor(deps: CloudProjectsDeps, options: CloudProjectsOptions) {
    this.#deps = deps;
    this.#options = options;
    this.#machineType = options.machineType ?? SCENE_MACHINE.instanceType;
    this.#usdPerHour = options.usdPerHour ?? SCENE_MACHINE.onDemandUsdPerHour;
    this.#pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.#clock = options.clock ?? systemClock;
  }

  /** What creating or stepping a project would cost. Starts nothing. */
  plan(action: ProjectAction): ProjectPlan {
    const { machineType, usdPerHour } = this;
    const rate = `$${usdPerHour.toFixed(2)}/hour`;
    const machine = `One ${machineType} (${rate}) booted from rendr's image, which switches itself off when the step ends.`;
    const notes = [machine];
    if (action === "init") notes.push("It saves a new empty scene as the project's one .blend.");
    if (action === "exec") notes.push("It runs the script in headless Blender against that .blend, then saves the scene.");
    if (action === "preview") notes.push("It renders one frame as Cycles on the CPU, at most 32 samples. The saved scene's engine is left as it is. This machine has no GPU, so EEVEE cannot render here.");
    return { action, machineType, usdPerHour, image: "gpu", notes };
  }

  /** Create the project and start the machine that writes its first scene. */
  async init(name?: string, onProgress: (message: string) => void = () => {}): Promise<{ projectId: string; runId: string }> {
    const ready = await this.#ready();
    const record: ProjectRecord = {
      id: this.#newId("p"),
      name: cleanName(name),
      createdAt: new Date(this.#clock.now()).toISOString(),
      scene: "scene.blend",
      machineType: this.#machineType,
      usdPerHour: this.#usdPerHour,
    };
    const run = await this.#begin(record, "init");
    return this.#launch(record, run, onProgress, ready);
  }

  /** Run `script` in headless Blender on the project's scene, then save it. */
  async exec(projectId: string, script: string, onProgress: (message: string) => void = () => {}): Promise<{ projectId: string; runId: string }> {
    const record = await this.#readyToStep(projectId);
    if (script.trim() === "" || script.includes("\0") || script.length > MAX_SCRIPT_CHARS) {
      throw new CloudError("invalid", "The Blender script must be non-empty text of at most 1 MB, with no null bytes.");
    }
    const run = await this.#begin(record, "exec");
    await this.#deps.storage.write(this.#runKey(projectId, run.id, "script.py"), script);
    onProgress("Uploaded the script");
    return this.#launch(record, run, onProgress);
  }

  /** Render one frame of the project's scene and, once followed, download the PNG. */
  async preview(projectId: string, frame?: number, onProgress: (message: string) => void = () => {}): Promise<{ projectId: string; runId: string }> {
    const record = await this.#readyToStep(projectId);
    if (frame !== undefined && (!Number.isInteger(frame) || frame < 0 || frame > 1_000_000)) {
      throw new CloudError("invalid", `Frame ${frame} isn't a frame rendr can preview.`);
    }
    const run = await this.#begin(record, "preview", frame);
    return this.#launch(record, run, onProgress);
  }

  /**
   * Read the run's result (and download a finished preview). Checks again until the run is done or
   * `waitMs` runs out. With no run id, follows the project's latest run.
   */
  async follow(projectId: string, options: { runId?: string; waitMs?: number; outFile?: string } = {}): Promise<ProjectRun> {
    const project = await this.#project(projectId);
    const runId = options.runId ?? project.latestRun;
    if (!runId) throw new CloudError("no-such-project", `Project ${projectId} has no runs yet.`);
    const run = await this.#run(projectId, runId);
    const deadline = this.#clock.now() + (options.waitMs ?? 0);
    for (;;) {
      const result = await this.#check(project, run, options.outFile);
      if (result.done || this.#clock.now() >= deadline) return result;
      await this.#clock.sleep(this.#pollMs);
    }
  }

  /** Download the project's .blend. It has no local copy until this. */
  async pull(projectId: string, file: string): Promise<void> {
    const project = await this.#project(projectId);
    if (!(await this.#sceneExists(project.id))) {
      throw new CloudError("scene-not-ready", `Project ${projectId} has no scene yet. Check \`rendr project status ${projectId}\` and wait until it is saved.`);
    }
    mkdirSync(dirname(file), { recursive: true });
    await this.#deps.storage.download(`projects/${projectId}/scene.blend`, file);
  }

  /** Writes the run, and the project if this is its first, and remembers the run as the latest. */
  async #begin(record: ProjectRecord, action: ProjectAction, frame?: number): Promise<RunRecord> {
    const run: RunRecord = {
      id: this.#newId("r"),
      projectId: record.id,
      action,
      createdAt: new Date(this.#clock.now()).toISOString(),
      machineType: this.#machineType,
      frame,
    };
    record.latestRun = run.id;
    await this.#deps.storage.write(`projects/${record.id}/project.json`, JSON.stringify(record, null, 2));
    await this.#deps.storage.write(this.#runKey(record.id, run.id, "run.json"), JSON.stringify(run, null, 2));
    return run;
  }

  async #launch(
    record: ProjectRecord,
    run: RunRecord,
    onProgress: (message: string) => void,
    ready?: { address: string; imageId: string; placements: Placement[] },
  ): Promise<{ projectId: string; runId: string }> {
    const { address, imageId, placements } = ready ?? (await this.#ready());
    const startupScript = projectScript({
      projectUrl: `${address}/projects/${record.id}`,
      run: run.id,
      action: run.action,
      frame: run.frame,
    });
    onProgress(`Starting a ${this.#machineType}`);
    const machineId = await startMachine(this.#deps, {
      placements,
      machineType: this.#machineType,
      imageId,
      jobId: run.id,
      startupScript,
      idleStopMinutes: this.#options.idleStopMinutes,
    });
    run.machineId = machineId;
    await this.#deps.storage.write(this.#runKey(record.id, run.id, "run.json"), JSON.stringify(run, null, 2));
    onProgress(`Started ${machineId} for project ${record.id}`);
    return { projectId: record.id, runId: run.id };
  }

  async #ready(): Promise<{ address: string; imageId: string; placements: Placement[] }> {
    const [image] = await this.#deps.images.list();
    if (image?.state !== "ready") throw new CloudError("not-set-up", "There's no GPU image yet. Create it with `rendr gpu setup`.");
    const placements = await this.#deps.network.placements(this.#machineType);
    const networkId = placements[0]?.networkId;
    if (!networkId) throw new CloudError("not-offered", `AWS doesn't offer ${this.#machineType} in any zone of your default VPC.`);
    const address = await this.#deps.storage.prepare(await this.#deps.network.storageRoute(networkId));
    return { address, imageId: image.id, placements };
  }

  /** The latest run has to finish before another exec or preview, or the two machines would both write the scene. */
  async #readyToStep(projectId: string): Promise<ProjectRecord> {
    const project = await this.#project(projectId);
    if (project.latestRun) {
      const run = await this.#run(project.id, project.latestRun);
      const outcome = await this.#outcome(project, run);
      if (!outcome.done) {
        throw new CloudError("busy", `Project ${project.id} is still running ${run.action} (${run.id}). Check \`rendr project status ${project.id}\` and wait until it finishes.`);
      }
    }
    if (!(await this.#sceneExists(project.id))) {
      throw new CloudError("scene-not-ready", `Project ${projectId} has no scene yet. Check \`rendr project status ${projectId}\` and wait until it is saved.`);
    }
    return project;
  }

  /** Whether scene.blend is in storage. A list, not a download: the file can be larger than this process should hold. */
  async #sceneExists(projectId: string): Promise<boolean> {
    const key = `projects/${projectId}/scene.blend`;
    const files = await this.#deps.storage.list(key);
    return files.some((file) => file.key === key);
  }

  async #check(project: ProjectRecord, run: RunRecord, outFile?: string): Promise<ProjectRun> {
    const outcome = await this.#outcome(project, run);
    let ok = outcome.ok;
    let failure = outcome.failure;
    let image: string | undefined;
    if (outcome.done && ok && run.action === "preview") {
      const target = outFile ?? join(homedir(), ".rendr", "projects", project.id, `${run.id}.png`);
      try {
        mkdirSync(dirname(target), { recursive: true });
        await this.#deps.storage.download(this.#runKey(project.id, run.id, "preview.png"), target);
        image = target;
      } catch {
        ok = false;
        failure = "the preview is missing from storage";
      }
    }
    const result: ProjectRun = {
      projectId: project.id,
      name: project.name,
      runId: run.id,
      action: run.action,
      done: outcome.done,
      ok: outcome.done && ok,
      sceneKey: `projects/${project.id}/scene.blend`,
      sceneReady: outcome.sceneReady,
      machinesOn: outcome.machinesOn,
    };
    if (outcome.stdout !== undefined) result.stdout = outcome.stdout.slice(-32_000);
    if (image) result.image = image;
    if (failure) result.failure = failure;
    return result;
  }

  /** Where a run is, without downloading the scene or a preview. */
  async #outcome(project: ProjectRecord, run: RunRecord): Promise<{ done: boolean; ok: boolean; failure?: string; machinesOn: number; sceneReady: boolean; stdout?: string }> {
    const { storage, machines, alarm } = this.#deps;
    const sceneKey = `projects/${project.id}/scene.blend`;
    const [statusText, stdout, listed, live] = await Promise.all([
      storage.read(this.#runKey(project.id, run.id, "status")),
      storage.read(this.#runKey(project.id, run.id, "stdout")),
      storage.list(sceneKey),
      machines.list(run.id),
    ]);
    const sceneReady = listed.some((file) => file.key === sceneKey);
    const on = live.filter((machine) => machine.state !== "stopping");
    const status = statusText?.trim();
    const age = this.#clock.now() - Date.parse(run.createdAt);
    let done = false;
    let ok = false;
    let failure: string | undefined;
    if (status === "done") {
      done = true;
      ok = true;
    } else if (status?.startsWith("failed")) {
      done = true;
      failure = status.slice("failed".length).trim() || "unknown error";
    } else if (!run.machineId) {
      done = true;
      failure = "its machine never started";
    } else if (on.length === 0 && age >= LISTING_GRACE_MS) {
      done = true;
      failure = "its machine switched itself off before it finished";
    }
    if (done && ok && run.action !== "preview" && !sceneReady) {
      ok = false;
      failure = "the scene is missing from storage";
    }
    if (done && run.machineId) await alarm.remove(run.machineId);
    return { done, ok, failure, machinesOn: on.length, sceneReady, stdout };
  }

  async #project(id: string): Promise<ProjectRecord> {
    if (!/^p-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/.test(id)) throw new CloudError("no-such-project", `"${id}" isn't a project id.`);
    const text = await this.#deps.storage.read(`projects/${id}/project.json`);
    if (!text) throw new CloudError("no-such-project", `There's no cloud project ${id}.`);
    return JSON.parse(text) as ProjectRecord;
  }

  async #run(projectId: string, runId: string): Promise<RunRecord> {
    if (!/^r-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/.test(runId)) throw new CloudError("no-such-project", `"${runId}" isn't a run id.`);
    const text = await this.#deps.storage.read(this.#runKey(projectId, runId, "run.json"));
    if (!text) throw new CloudError("no-such-project", `Project ${projectId} has no run ${runId}.`);
    return JSON.parse(text) as RunRecord;
  }

  #runKey(projectId: string, runId: string, name: string): string {
    return `projects/${projectId}/runs/${runId}/${name}`;
  }

  /** Sortable and readable: p-20261118-100000-a1b2. */
  #newId(prefix: "p" | "r"): string {
    const stamp = new Date(this.#clock.now()).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    return `${prefix}-${stamp}-${randomBytes(2).toString("hex")}`;
  }

  get machineType(): string {
    return this.#machineType;
  }

  get usdPerHour(): number {
    return this.#usdPerHour;
  }
}

function cleanName(name: string | undefined): string {
  const cleaned = (name ?? "Untitled").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
  if (!cleaned) throw new CloudError("invalid", "The project name is empty.");
  return cleaned;
}
