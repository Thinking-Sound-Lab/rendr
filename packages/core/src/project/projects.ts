import { closeSync, mkdirSync, openSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import { MACHINES, machineSpec, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { shortReason, withOtherMachines } from "../cloud/capacity.ts";
import { downloadFiles } from "../cloud/downloads.ts";
import { CloudError, errorText, withNote } from "../cloud/errors.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobMachineSnapshot, JobStorage, StoredFile } from "../cloud/machine.ts";
import { isFinished, launchTarget, machineOutcome, markCancelled, newId, startMachine, waitUntil, type LaunchTarget } from "../cloud/one-machine.ts";
import { cloudFile } from "../cloud/startup-script.ts";
import { localFiles, looksLikeBlend, megabytes, parseManifest, sha256, type FilesManifest, type LocalFile } from "./files.ts";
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
  /** The step the project's machine does next, or did last. */
  latestRun?: string;
}

/** Frames to render. A missing step is the scene's own. */
export interface FrameSpan {
  start: number;
  end: number;
  step?: number;
}

/** One step, in projects/<id>/runs/<run>/run.json. */
export interface RunRecord {
  id: string;
  projectId: string;
  action: ProjectAction;
  createdAt: string;
  machineType: string;
  /** The machine that does it. Until it's named, the machine rendr is starting waits. */
  machineId?: string;
  /** Preview only. Absent means the scene's current frame. */
  frame?: number;
  /** Render only. Absent means the scene's frame range. */
  frames?: FrameSpan;
  /** Init only: the name of the .blend uploaded from the user's computer as the scene. No machine does such a run. */
  from?: string;
}

/** What a project command would start. Nothing in the cloud is touched. */
export interface ProjectPlan {
  action: ProjectAction;
  machineType: string;
  gpu: string;
  usdPerHour: number;
  idleStopMinutes: number;
  notes: string[];
}

/** A render's frames: how many there are, and where they were downloaded. */
export interface ProjectRender {
  /** Known once Blender has opened the scene. */
  start?: number;
  end?: number;
  step?: number;
  /** Frames the machine has written. */
  framesRendered: number;
  framesTotal?: number;
  framesDownloaded: number;
  /** Frames rendered but not downloaded yet, because this call ran out of time. The next status gets them. */
  downloadsPending: boolean;
  outDir: string;
  /** True when the scene saves a video, which is made from the frames once they're all rendered. */
  video: boolean;
  /** The downloaded video. */
  videoFile?: string;
  videoFailure?: string;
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
  /** True once a machine has saved the scene, or it was uploaded. */
  sceneReady: boolean;
  /** Init from a .blend on the user's computer: its file name. */
  from?: string;
  stdout?: string;
  /** Local path of the preview, once it has been downloaded. */
  image?: string;
  render?: ProjectRender;
  failure?: string;
  /** The project's GPU machines that are on, and billed. */
  machinesOn: number;
  usdPerHour: number;
  idleStopMinutes: number;
}

/** What `cancel` did. */
export interface ProjectCancel {
  projectId: string;
  runId: string;
  action: ProjectAction;
  /** Machines it had to delete because the run didn't stop when asked. */
  machines: string[];
  /** The run had already finished, so there was nothing to stop. */
  alreadyDone: boolean;
}

/** What `upload` did. Paths are the files' paths beside the scene. */
export interface ProjectUpload {
  projectId: string;
  /** Sent this time. */
  sent: string[];
  sentBytes: number;
  /** The project already had them, unchanged, so they weren't sent again. */
  unchanged: string[];
  /** Not sent before the call's time ran out. The same call again sends them, a big one from the parts that went up. */
  pending: string[];
  pendingBytes: number;
  /** In the folder but not uploaded: hidden files and Blender's .blend1 backups. */
  left: string[];
}

/** What `initFrom` did. */
export interface ProjectStart {
  projectId: string;
  /** The .blend on this computer. */
  file: string;
  bytes: number;
  /** The init run, once the scene is in storage. Absent when the call's time ran out first: the same call with the project carries on. */
  runId?: string;
}

/** What `stop` did. */
export interface ProjectStop {
  projectId: string;
  /** The machines it deleted. */
  machines: string[];
  /** A run that was still going, now cancelled. */
  cancelledRun?: string;
}

export interface CloudProjectsDeps {
  machines: JobMachines;
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall" | "storageRoute">;
  storage: JobStorage;
  alarm: IdleAlarm;
}

export interface CloudProjectsOptions {
  /** The GPU a new project's machine has (rendr's configured one). A project keeps its own after that. */
  machineType: MachineType;
  /** The machine switches itself off after this many minutes without a step. */
  idleStopMinutes: number;
  /** …and once it has been on this many hours, whatever it's doing. */
  maxRunHours: number;
  pollMs?: number;
  /** How long `cancel` waits for the machine to stop the run before deleting the machine. */
  cancelWaitMs?: number;
  clock?: Clock;
}

/** A step on a machine that's on takes seconds, so status is checked often. Each check is a few cheap requests. */
const DEFAULT_POLL_MS = 2_000;
const CANCEL_POLL_MS = 2_000;
/** However short the wait, a status call downloads for this long: a preview, or a render's next frames. */
const DOWNLOAD_BUDGET_MS = 60_000;
/** A step other than a render goes to a machine only if it has this long before its max-hours shutdown. */
const MIN_TIME_LEFT_MS = 30 * 60_000;
/** A machine idle for this much less than its idle limit is about to switch itself off: a step isn't handed to it. */
const IDLE_MARGIN_MS = 2 * 60_000;
const DEFAULT_CANCEL_WAIT_MS = 30_000;
const MAX_SCRIPT_CHARS = 1_000_000;
const MAX_FRAME = 1_000_000;
/** Kept in step with PREVIEW_SAMPLES in cloud/project-job.sh. */
const PREVIEW_SAMPLES = 128;
const PROJECT_ID = /^p-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;
const RUN_ID = /^r-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;
const ACTIONS: readonly ProjectAction[] = ["init", "exec", "preview", "render"];
/** Files going up at once. Each big one goes up a few parts at a time. */
const FILES_AT_ONCE = 4;

/** Where a run is, read from storage and the cloud without downloading anything big. */
interface RunOutcome {
  done: boolean;
  ok: boolean;
  failure?: string;
  machinesOn: number;
  /** The type of a project machine that's on, if one is. */
  machineType?: string;
  /** When the run's status was last written: for a finished run, when it finished. */
  statusModified?: Date;
  sceneReady: boolean;
  stdout?: string;
}

/**
 * A cloud project is one .blend in job storage, built, previewed and rendered on one GPU machine started from
 * rendr's image (Blender is already on it). The machine stays on between steps, so only the first step waits for
 * it to start, and switches itself off after `idleStopMinutes` without one; the next step starts another. It's
 * billed the whole time it's on. Each step is a fresh Blender on the scene the last one saved.
 */
export class CloudProjects {
  #deps: CloudProjectsDeps;
  #options: CloudProjectsOptions;
  #pollMs: number;
  #clock: Clock;

  constructor(deps: CloudProjectsDeps, options: CloudProjectsOptions) {
    this.#deps = deps;
    this.#options = options;
    this.#pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.#clock = options.clock ?? systemClock;
  }

  /** What a step would cost, on `machine` or rendr's configured type. With `from`, init uploads that .blend instead. Starts nothing. */
  plan(action: ProjectAction, machine?: MachineType, from?: string): ProjectPlan {
    const spec = MACHINES[machine ?? this.#options.machineType];
    const idle = this.#options.idleStopMinutes;
    if (action === "init" && from !== undefined) {
      const bytes = checkBlend(from);
      const notes = [
        `It uploads ${basename(from)} (${megabytes(bytes)}) from this computer as the project's one .blend, as it is. No GPU machine starts: ` +
          `the project's first exec, preview or render starts one (${spec.instanceType}, ${spec.gpu}, $${spec.onDemandUsdPerHour.toFixed(2)}/hour).`,
        "Files the scene uses beside it (linked .blend files, textures) go up with `rendr project upload`, at the same paths relative to the scene's folder.",
      ];
      return { action, machineType: spec.instanceType, gpu: spec.gpu, usdPerHour: spec.onDemandUsdPerHour, idleStopMinutes: idle, notes };
    }
    const notes = [
      `Runs on the project's GPU machine: one ${spec.instanceType} (${spec.gpu}, $${spec.onDemandUsdPerHour.toFixed(2)}/hour) from rendr's image. ` +
        `If it's off, rendr starts it, which takes a few minutes. It stays on for the next step and switches itself off after ${idle} minutes ` +
        "with nothing to do. It's billed the whole time it's on.",
    ];
    if (action === "init") notes.push("It saves a new empty scene as the project's one .blend.");
    if (action === "exec") notes.push("It runs the script in headless Blender against that .blend, packs any files the script loaded into it, then saves the scene.");
    if (action === "preview") notes.push(`It renders one frame on the GPU with the scene's own engine (Cycles at most ${PREVIEW_SAMPLES} samples). The saved scene isn't changed.`);
    if (action === "render") {
      notes.push(
        "It renders the scene's frames (or the ones named) on the GPU, uploading each as it's written, and makes the scene's video from them if it saves one. " +
          "`rendr project status` downloads them. Render a few frames first to see how long one takes. A render runs on a machine that " +
          `has at least ${this.#options.maxRunHours / 2} of its ${this.#options.maxRunHours} hours left, and stops when the machine has been on ` +
          `${this.#options.maxRunHours} hours: \`rendr render\` splits a longer one across machines.`,
      );
    }
    return { action, machineType: spec.instanceType, gpu: spec.gpu, usdPerHour: spec.onDemandUsdPerHour, idleStopMinutes: idle, notes };
  }

  /**
   * Create a project and have its machine save an empty scene. With `projectId`, make the scene of a project whose
   * init didn't save one, instead of creating another project.
   */
  async init(name?: string, onProgress: (message: string) => void = () => {}, projectId?: string, machine?: MachineType): Promise<{ projectId: string; runId: string }> {
    if (projectId) return this.#step(projectId, "init", { machine }, onProgress);
    const type = machine ?? this.#options.machineType;
    const spec = MACHINES[type];
    const project: ProjectRecord = {
      id: newId(this.#clock, "p"),
      name: cleanName(name),
      createdAt: new Date(this.#clock.now()).toISOString(),
      scene: "scene.blend",
      machineType: spec.instanceType,
      usdPerHour: spec.onDemandUsdPerHour,
    };
    const target = await this.#target(type);
    const run = this.#newRun(project.id, "init", type);
    await this.#writeRun(run);
    project.latestRun = run.id;
    if (!(await this.#deps.storage.writeIf(this.#projectKey(project.id), JSON.stringify(project, null, 2), undefined))) {
      throw new CloudError("busy", "Another project got the same id at the same moment. Try again.");
    }
    try {
      await this.#launch(project.id, run, target, onProgress, type);
    } catch (error) {
      throw withNote(error, `Project ${project.id} was created without a scene: make it with \`rendr project init ${project.id} --yes\` once that's fixed.`);
    }
    return { projectId: project.id, runId: run.id };
  }

  /**
   * Start a project from a .blend on this computer: upload it, as it is, as the project's scene. No machine starts.
   * With `projectId`, the scene of a project that has none (its init failed, or this upload stopped part way). Files
   * the scene uses beside it go up with `upload`. The upload stops when `waitMs` runs out, and the same call with the
   * project carries on from the parts that went up.
   */
  async initFrom(
    file: string,
    options: { name?: string; projectId?: string; machine?: MachineType; waitMs?: number; onProgress?: (message: string) => void } = {},
  ): Promise<ProjectStart> {
    const { storage } = this.#deps;
    const onProgress = options.onProgress ?? (() => {});
    const bytes = checkBlend(file);
    let projectId = options.projectId;
    if (projectId === undefined) {
      const type = options.machine ?? this.#options.machineType;
      // The image, network and storage the project's first step needs, checked before anything is recorded.
      await this.#target(type);
      const spec = MACHINES[type];
      const project: ProjectRecord = {
        id: newId(this.#clock, "p"),
        name: cleanName(options.name),
        createdAt: new Date(this.#clock.now()).toISOString(),
        scene: "scene.blend",
        machineType: spec.instanceType,
        usdPerHour: spec.onDemandUsdPerHour,
      };
      if (!(await storage.writeIf(this.#projectKey(project.id), JSON.stringify(project, null, 2), undefined))) {
        throw new CloudError("busy", "Another project got the same id at the same moment. Try again.");
      }
      projectId = project.id;
    }
    const { project, version } = await this.#claimable(projectId, "init");
    const type = options.machine ?? this.#projectMachine(project);

    onProgress(`Uploading ${basename(file)} (${megabytes(bytes)}) as project ${projectId}'s scene`);
    const stopped = await this.#untilDeadline(options.waitMs, (signal) => storage.upload(`projects/${projectId}/scene.blend`, file, { signal }));
    if (stopped) return { projectId, file, bytes };

    // Recorded as done: there's nothing for a machine to do. Its files first, as for any run, then the project names it.
    const run = this.#newRun(projectId, "init", type);
    run.from = basename(file);
    await this.#writeRun(run);
    await storage.write(this.#runKey(projectId, run.id, "stdout"), `rendr: the scene is ${run.from}, uploaded from this computer.\n`);
    await storage.write(this.#runKey(projectId, run.id, "status"), "done");
    const next: ProjectRecord = { ...project, latestRun: run.id, machineType: MACHINES[type].instanceType, usdPerHour: MACHINES[type].onDemandUsdPerHour };
    if (!(await storage.writeIf(this.#projectKey(projectId), JSON.stringify(next, null, 2), version))) {
      throw new CloudError("busy", `Another step of project ${projectId} started while its scene was uploading. Check \`rendr project status ${projectId}\`.`);
    }
    return { projectId, file, bytes, runId: run.id };
  }

  /**
   * Upload `source`, a file or a folder with everything in it, to the project: each file at its path relative to the
   * folder (a file at its name), under `into` if given. Each step's machine puts the project's files beside the scene,
   * so the scene's relative paths (//chars/mia.blend) find them. Files the project already has, unchanged, aren't sent
   * again. Sending stops when `waitMs` runs out; the same call again sends the rest, a big file from the parts that
   * went up. A file counts as uploaded once it's in the project's list (files.json), which the machine reads.
   */
  async upload(projectId: string, source: string, options: { into?: string; waitMs?: number; onProgress?: (message: string) => void } = {}): Promise<ProjectUpload> {
    const { storage } = this.#deps;
    const onProgress = options.onProgress ?? (() => {});
    await this.#project(projectId);
    const { files, left } = localFiles(source, options.into);
    if (!files.length) {
      throw new CloudError("invalid", `${source} has no files to upload${left.length ? ` (hidden files and .blend1 backups are left out)` : ""}.`);
    }
    const key = this.#filesKey(projectId);
    const listed = parseManifest(await storage.read(key), key).files;
    const result: ProjectUpload = { projectId, sent: [], sentBytes: 0, unchanged: [], pending: [], pendingBytes: 0, left };
    const queue: Array<LocalFile & { sha256: string }> = [];
    for (const file of files) {
      const hash = await sha256(file.file);
      if (listed[file.path]?.sha256 === hash && listed[file.path]?.size === file.size) result.unchanged.push(file.path);
      else queue.push({ ...file, sha256: hash });
    }

    // Each file sent is added to the list. Writes go one at a time, and one takes every file sent while the last was going.
    let unlisted: FilesManifest["files"] = {};
    let listing = Promise.resolve();
    const list = (file: LocalFile & { sha256: string }) => {
      unlisted[file.path] = { size: file.size, sha256: file.sha256 };
      listing = listing.then(async () => {
        const batch = unlisted;
        unlisted = {};
        if (Object.keys(batch).length) await this.#list(projectId, batch);
      });
      return listing;
    };
    // The first failure stops the other files; the deadline stops them all. What's stopped is left for the next call.
    let failure: unknown;
    const halt = new AbortController();
    await this.#untilDeadline(options.waitMs, async (deadline) => {
      const signal = AbortSignal.any([deadline, halt.signal]);
      const worker = async () => {
        for (let file = queue.shift(); file; file = queue.shift()) {
          if (!signal.aborted) {
            onProgress(`Uploading ${file.path} (${megabytes(file.size)})`);
            try {
              await storage.upload(`projects/${projectId}/files/${file.path}`, file.file, { signal });
              await list(file);
              result.sent.push(file.path);
              result.sentBytes += file.size;
              continue;
            } catch (error) {
              if (!signal.aborted) {
                failure ??= error;
                halt.abort();
              }
            }
          }
          result.pending.push(file.path);
          result.pendingBytes += file.size;
        }
      };
      await Promise.all(Array.from({ length: Math.min(FILES_AT_ONCE, queue.length) }, worker));
    });
    if (failure !== undefined) {
      throw result.sent.length ? withNote(failure, `The ${result.sent.length} files sent before it are kept: the same command again sends only the rest.`) : failure;
    }
    for (const names of [result.sent, result.pending]) names.sort();
    return result;
  }

  /** Run `script` in headless Blender on the project's scene, then save it. */
  async exec(projectId: string, script: string, onProgress: (message: string) => void = () => {}, machine?: MachineType): Promise<{ projectId: string; runId: string }> {
    if (script.trim() === "" || script.includes("\0") || script.length > MAX_SCRIPT_CHARS) {
      throw new CloudError("invalid", "The Blender script must be non-empty text of at most 1 MB, with no null bytes.");
    }
    return this.#step(projectId, "exec", { files: { "script.py": script }, machine }, onProgress);
  }

  /** Render one frame of the project's scene on the GPU and, once followed, download the PNG. */
  async preview(projectId: string, frame?: number, onProgress: (message: string) => void = () => {}, machine?: MachineType): Promise<{ projectId: string; runId: string }> {
    if (frame !== undefined && !isFrame(frame)) throw new CloudError("invalid", `Frame ${frame} isn't a frame rendr can preview.`);
    return this.#step(projectId, "preview", { frame, machine }, onProgress);
  }

  /** Render the scene's frames, or `frames`, on the project's GPU machine. Followed, they download as they're written. */
  async render(projectId: string, frames?: FrameSpan, onProgress: (message: string) => void = () => {}, machine?: MachineType): Promise<{ projectId: string; runId: string }> {
    const badStep = frames?.step !== undefined && (!Number.isInteger(frames.step) || frames.step < 1);
    if (frames && (!isFrame(frames.start) || !isFrame(frames.end) || frames.end < frames.start || badStep)) {
      throw new CloudError("invalid", `Frames ${frames.start}-${frames.end} aren't frames rendr can render. Name a start and an end from 0 up, start first.`);
    }
    return this.#step(projectId, "render", { frames, machine }, onProgress);
  }

  /**
   * Read the run's result, downloading a finished preview or a render's frames. Checks again until the run is done
   * or `waitMs` runs out. With no run id, follows the project's latest run. `out` is the preview's file, or the
   * folder a render's frames and video go to.
   */
  async follow(projectId: string, options: { runId?: string; waitMs?: number; out?: string } = {}): Promise<ProjectRun> {
    const project = await this.#project(projectId);
    const run = await this.#run(projectId, this.#runIdOf(project, options.runId));
    const began = this.#clock.now();
    const deadline = began + (options.waitMs ?? 0);
    // Downloads stop with the wait too, so a call returns in time however many frames there are.
    const downloadBy = Math.max(deadline, began + DOWNLOAD_BUDGET_MS);
    for (;;) {
      const result = await this.#check(project, run, options.out, downloadBy);
      if (result.done || !(await waitUntil(this.#clock, deadline, this.#pollMs))) return result;
    }
  }

  /**
   * Stop the project's latest run (or `runId`). The machine stops Blender and stays on for the next step; if it
   * doesn't within half a minute, rendr deletes the machine. The scene stays as the last finished step saved it.
   */
  async cancel(projectId: string, runId?: string): Promise<ProjectCancel> {
    const { storage } = this.#deps;
    const project = await this.#project(projectId);
    let run = await this.#run(projectId, this.#runIdOf(project, runId));
    const status = () => storage.read(this.#runKey(projectId, run.id, "status"));
    const result: ProjectCancel = { projectId, runId: run.id, action: run.action, machines: [], alreadyDone: false };
    if (isFinished(await status())) return { ...result, alreadyDone: true };

    await storage.write(this.#runKey(projectId, run.id, "cancel"), "cancel");
    const deadline = this.#clock.now() + (this.#options.cancelWaitMs ?? DEFAULT_CANCEL_WAIT_MS);
    do {
      const text = await status();
      // The machine marks it cancelled; any other last status means it finished first.
      if (isFinished(text)) return { ...result, alreadyDone: text!.trim() !== "failed cancelled" };
    } while (await waitUntil(this.#clock, deadline, CANCEL_POLL_MS));

    // The machine didn't stop the run: it hadn't started it, or it's stuck. Delete it. Read the run again first, in
    // case rendr has named its machine since. If it still hasn't and the run is the project's latest, its machine is
    // one rendr is still starting for it: started since the run was recorded.
    run = await this.#run(projectId, run.id);
    const latest = (await this.#project(projectId)).latestRun === run.id;
    const recorded = Date.parse(run.createdAt) - 60_000;
    const machines = await this.#deleteMachines(projectId, (machine) =>
      run.machineId ? machine.id === run.machineId : latest && (!machine.startedAt || machine.startedAt.getTime() >= recorded),
    );
    const final = await markCancelled(storage, this.#runKey(projectId, run.id, "status"));
    return { ...result, machines, alreadyDone: final !== "failed cancelled" };
  }

  /** Switch the project's GPU machine off now, cancelling a run that's still going. The scene is kept. */
  async stop(projectId: string): Promise<ProjectStop> {
    const project = await this.#project(projectId);
    // Whether the latest run is still going, asked before its machine goes: a run that already failed keeps its reason.
    const latest = project.latestRun ? await this.#run(projectId, project.latestRun) : undefined;
    const going = latest ? !(await this.#outcome(projectId, latest)).done : false;
    const result: ProjectStop = { projectId, machines: await this.#deleteMachines(projectId, () => true) };
    if (latest && going && (await markCancelled(this.#deps.storage, this.#runKey(projectId, latest.id, "status"))) === "failed cancelled") {
      result.cancelledRun = latest.id;
    }
    return result;
  }

  /** Download the project's .blend. It has no local copy until this. */
  async pull(projectId: string, file: string): Promise<void> {
    await this.#project(projectId);
    if (!(await this.#sceneExists(projectId))) {
      throw new CloudError("scene-not-ready", `Project ${projectId} has no scene yet. Check \`rendr project status ${projectId}\` and wait until it is saved.`);
    }
    mkdirSync(dirname(file), { recursive: true });
    await this.#deps.storage.download(`projects/${projectId}/scene.blend`, file);
  }

  /**
   * A step on an existing project: on its machine if one is on and fit for it, or on a new one. The run is recorded as
   * the project's latest only if the latest run is done and the scene is (or, for init, isn't) there. The check and the
   * write are one step: project.json is replaced only if it hasn't changed since it was read, so of two steps started
   * at once, one is refused. The run and its files are written first: a machine starts on a run as soon as the project
   * names it. What the decision needs is read once, in parallel where the order doesn't matter: every AWS request costs
   * the agent waiting a third of a second or so.
   */
  async #step(
    projectId: string,
    action: ProjectAction,
    extra: { files?: Record<string, string>; frame?: number; frames?: FrameSpan; machine?: MachineType },
    onProgress: (message: string) => void,
  ): Promise<{ projectId: string; runId: string }> {
    const { storage } = this.#deps;
    const { project, version, listed, outcome } = await this.#claimable(projectId, action);

    // The project's machine type, unless this step names another; the project keeps the one named.
    const type = extra.machine ?? this.#projectMachine(project);
    const [machine] = listed.filter(isLive);
    const why = machine && (await this.#replaceReason(projectId, machine, action, outcome?.statusModified, type));
    const on = why ? undefined : machine;
    // Checked before the run is recorded, so a missing image or firewall leaves nothing behind.
    const target = on ? undefined : await this.#target(type);
    const run = this.#newRun(projectId, action, type);
    if (extra.frame !== undefined) run.frame = extra.frame;
    if (extra.frames) run.frames = extra.frames;
    if (on) run.machineId = on.id;
    await Promise.all([this.#writeRun(run), ...Object.entries(extra.files ?? {}).map(([name, text]) => storage.write(this.#runKey(projectId, run.id, name), text))]);
    const next: ProjectRecord = { ...project, latestRun: run.id, machineType: type, usdPerHour: MACHINES[type].onDemandUsdPerHour };
    if (!(await storage.writeIf(this.#projectKey(projectId), JSON.stringify(next, null, 2), version))) {
      throw new CloudError("busy", `Another step of project ${projectId} started at the same moment. Check \`rendr project status ${projectId}\` and try again once it finishes.`);
    }

    if (on) {
      onProgress(`Using ${on.id}, the project's GPU machine, which is already on`);
    } else {
      // Only now this step holds the project: a step refused, or one that lost a race, mustn't switch off a machine
      // another step may have just been handed.
      if (machine && why) {
        await this.#deleteMachines(projectId, (candidate) => candidate.id === machine.id);
        onProgress(`Switched off ${machine.id}, the project's machine, since ${why}`);
      }
      await this.#launch(projectId, run, target!, onProgress, type);
    }
    return { projectId, runId: run.id };
  }

  /**
   * The project, if an `action` step may start on it now: its latest run is done, and it has a scene, or for init
   * hasn't. With the version of project.json the step must claim it at, the machines, and how the latest run went.
   */
  async #claimable(projectId: string, action: ProjectAction) {
    // The machines are listed before the latest run's status is read (in #outcome), as everywhere.
    const [{ project, version }, listed] = await Promise.all([this.#projectVersioned(projectId), this.#deps.machines.list(projectId)]);
    const latest = project.latestRun ? await this.#run(projectId, project.latestRun) : undefined;
    const outcome = latest && (await this.#outcome(projectId, latest, listed));
    if (latest && outcome && !outcome.done) {
      throw new CloudError(
        "busy",
        `Project ${projectId} is still running ${latest.action} (${latest.id}). Check \`rendr project status ${projectId}\` and wait until it finishes, or stop it with \`rendr project cancel ${projectId}\`.`,
      );
    }
    const sceneReady = outcome?.sceneReady ?? (await this.#sceneExists(projectId));
    if (action === "init" && sceneReady) {
      throw new CloudError("invalid", `Project ${projectId} already has a scene. Change it with \`rendr project exec ${projectId}\`.`);
    }
    if (action !== "init" && !sceneReady) {
      const why = latest ? ` Its last run (${latest.action} ${latest.id}) ended without saving one${outcome?.failure ? `: ${outcome.failure}` : ""}.` : "";
      throw new CloudError(
        "scene-not-ready",
        `Project ${projectId} has no scene.${why} Make it with \`rendr project init ${projectId} --yes\`, or start it from a .blend on this computer with \`rendr project init ${projectId} --from <file.blend> --yes\`.`,
      );
    }
    return { project, version, listed, outcome };
  }

  /** Runs `work` with a signal that aborts once `waitMs` has gone by (never, without it). True if that stopped it. */
  async #untilDeadline(waitMs: number | undefined, work: (signal: AbortSignal) => Promise<void>): Promise<boolean> {
    const stop = new AbortController();
    const timer = waitMs === undefined ? undefined : setTimeout(() => stop.abort(), Math.max(0, waitMs));
    try {
      await work(stop.signal);
      return false;
    } catch (error) {
      if (stop.signal.aborted) return true;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Adds files to the project's list. A write that loses to another upload's reads the list again. */
  async #list(projectId: string, files: FilesManifest["files"]): Promise<void> {
    const { storage } = this.#deps;
    const key = this.#filesKey(projectId);
    for (let attempt = 0; attempt < 10; attempt++) {
      const current = await storage.readVersioned(key);
      const manifest = parseManifest(current?.text, key);
      Object.assign(manifest.files, files);
      if (await storage.writeIf(key, JSON.stringify(manifest), current?.version)) return;
    }
    throw new CloudError("busy", `Other uploads to project ${projectId} kept changing its list of files at the same time. Upload again.`);
  }

  /**
   * Why `machine` shouldn't take an `action` step, so rendr switches it off and starts another, or undefined if it
   * can. Asked only once the latest run has finished (`finishedAt`, when its status was written), so a machine still
   * running a step is never replaced.
   */
  async #replaceReason(projectId: string, machine: JobMachineSnapshot, action: ProjectAction, finishedAt: Date | undefined, type: MachineType): Promise<string | undefined> {
    const wanted = MACHINES[type].instanceType;
    if (machine.type !== wanted) return `it's a ${machine.type} and the project uses a ${wanted}`;
    // The limits the machine keeps, from its image; rendr's config may have changed since the image was made.
    const limits = await this.#machineLimits(projectId, machine.id);
    const now = this.#clock.now();
    const maxMs = limits.maxHours * 3_600_000;
    if (machine.startedAt) {
      const left = maxMs - (now - machine.startedAt.getTime());
      if (left < (action === "render" ? maxMs / 2 : MIN_TIME_LEFT_MS)) {
        return `it switches itself off in ${Math.max(0, Math.round(left / 60_000))} minutes, when it has been on ${limits.maxHours} hours`;
      }
    }
    // Idle since its last run finished, as far as rendr can tell.
    const idleMs = limits.idleMinutes * 60_000;
    if (finishedAt && now - finishedAt.getTime() > idleMs - Math.min(IDLE_MARGIN_MS, idleMs / 2)) {
      return "it's about to switch itself off for having nothing to do";
    }
    return undefined;
  }

  /** The idle and max-hours limits `machineId` reports from its image, or rendr's config's if it hasn't. */
  async #machineLimits(projectId: string, machineId: string): Promise<{ idleMinutes: number; maxHours: number }> {
    const fallback = { idleMinutes: this.#options.idleStopMinutes, maxHours: this.#options.maxRunHours };
    try {
      const value = JSON.parse((await this.#deps.storage.read(`projects/${projectId}/machines/${machineId}.json`)) ?? "null") as Record<string, unknown> | null;
      const count = (part: unknown): part is number => Number.isInteger(part) && (part as number) > 0;
      return value && count(value.idleMinutes) && count(value.maxHours) ? { idleMinutes: value.idleMinutes, maxHours: value.maxHours } : fallback;
    } catch {
      return fallback;
    }
  }

  /** Starts a GPU machine for the project and hands it `run`. */
  async #launch(projectId: string, run: RunRecord, target: LaunchTarget, onProgress: (message: string) => void, type: MachineType): Promise<void> {
    const { storage, machines, alarm, network } = this.#deps;
    const spec = MACHINES[type];
    onProgress(`Starting the project's GPU machine, a ${spec.instanceType}`);
    let machineId: string;
    try {
      // Its program, and the Blender side of previews and renders it shares with render machines. EC2 caps a
      // startup script at 16 KB, so the machine downloads them.
      await storage.write(`projects/${projectId}/machine/project-machine.py`, cloudFile("project-machine.py"));
      await storage.write(`projects/${projectId}/machine/render-blender.py`, cloudFile("render-blender.py"));
      machineId = await startMachine(this.#deps, {
        target,
        machineType: spec.instanceType,
        jobId: projectId,
        startupScript: projectScript({ projectUrl: `${target.address}/projects/${projectId}` }),
        idleStopMinutes: this.#options.idleStopMinutes,
      });
    } catch (error) {
      // Recorded, so the project isn't left waiting on a run that will never start.
      await this.#fail(run, `its machine didn't start: ${shortReason(error)}`);
      throw await withOtherMachines(error, network, spec.instanceType);
    }
    run.machineId = machineId;
    try {
      // The machine waits for its id here before it starts on the run.
      await this.#writeRun(run);
    } catch (error) {
      await machines.remove(machineId).catch(() => {});
      await alarm.remove(machineId).catch(() => {});
      await this.#fail(run, `rendr couldn't hand the run to its machine: ${errorText(error)}`);
      throw error;
    }
    // Housekeeping for machines that have switched themselves off since; it doesn't matter if it fails.
    await alarm.prune().catch(() => {});
    onProgress(`Started ${machineId} for project ${projectId}. It stays on between steps.`);
  }

  /** Where a machine of `type` starts. If the region doesn't offer it, the error lists the types it does. */
  async #target(type: MachineType): Promise<LaunchTarget> {
    try {
      return await launchTarget(this.#deps, MACHINES[type].instanceType);
    } catch (error) {
      throw await withOtherMachines(error, this.#deps.network, MACHINES[type].instanceType);
    }
  }

  /** The machine type the project uses: the one it was last given, or rendr's configured type. */
  #projectMachine(project: ProjectRecord): MachineType {
    return machineSpec(project.machineType) ? (project.machineType as MachineType) : this.#options.machineType;
  }

  /**
   * Deletes the project's machines `which` picks, including stopped ones (their disk is still billed). Returns those
   * it deleted; one already switching itself off is left to go.
   */
  async #deleteMachines(projectId: string, which: (machine: JobMachineSnapshot) => boolean): Promise<string[]> {
    const { machines, alarm } = this.#deps;
    const doomed = (await machines.list(projectId)).filter((machine) => machine.state !== "stopping" && which(machine));
    for (const machine of doomed) {
      await machines.remove(machine.id);
      await alarm.remove(machine.id);
    }
    return doomed.map((machine) => machine.id);
  }

  async #fail(run: RunRecord, reason: string): Promise<void> {
    await this.#deps.storage.write(this.#runKey(run.projectId, run.id, "status"), `failed ${reason.replace(/\s+/g, " ")}`).catch(() => {});
  }

  /** Whether scene.blend is in storage. A list, not a download: the file can be larger than this process should hold. */
  async #sceneExists(projectId: string): Promise<boolean> {
    const key = `projects/${projectId}/scene.blend`;
    const files = await this.#deps.storage.list(key);
    return files.some((file) => file.key === key);
  }

  async #check(project: ProjectRecord, run: RunRecord, out: string | undefined, downloadBy: number): Promise<ProjectRun> {
    const outcome = await this.#outcome(project.id, run);
    let ok = outcome.ok;
    let failure = outcome.failure;
    let image: string | undefined;
    let render: ProjectRender | undefined;
    if (outcome.done && ok && run.action === "preview") {
      const target = out ?? join(homedir(), ".rendr", "projects", project.id, `${run.id}.png`);
      if (await this.#downloadPreview(project.id, run.id, target)) image = target;
      else [ok, failure] = [false, "the preview is missing from storage"];
    }
    if (run.action === "render") {
      render = await this.#followRender(project.id, run.id, outcome.done, out ?? join(homedir(), ".rendr", "projects", project.id, run.id), downloadBy);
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
      // The machine that's on, which may not be the configured type until the next step replaces it.
      usdPerHour: machineSpec(outcome.machineType ?? "")?.onDemandUsdPerHour ?? MACHINES[this.#projectMachine(project)].onDemandUsdPerHour,
      idleStopMinutes: this.#options.idleStopMinutes,
    };
    if (outcome.stdout !== undefined) result.stdout = outcome.stdout.slice(-32_000);
    if (run.from) result.from = run.from;
    if (image) result.image = image;
    if (render) result.render = render;
    if (failure) result.failure = failure;
    return result;
  }

  /**
   * False when the machine saved no preview. Skips the download when `target` already has it. One PNG: it downloads
   * whatever the time, so a finished preview is always on disk when status says so.
   */
  async #downloadPreview(projectId: string, runId: string, target: string): Promise<boolean> {
    const key = this.#runKey(projectId, runId, "preview.png");
    const file = (await this.#deps.storage.list(key)).find((stored) => stored.key === key);
    if (!file) return false;
    await this.#download(projectId, runId, [file], () => target, undefined);
    return true;
  }

  /**
   * A render's frames, downloaded as they arrive. For a scene that saves a video, only the video downloads, once
   * it's made; if making it failed, the frames do.
   */
  async #followRender(projectId: string, runId: string, done: boolean, outDir: string, downloadBy: number): Promise<ProjectRender> {
    const { storage } = this.#deps;
    const info = parseRender(await storage.read(this.#runKey(projectId, runId, "render.json")));
    const frames = await storage.list(this.#runKey(projectId, runId, "frames/"));
    const videoStatus = info.video ? (await storage.read(this.#runKey(projectId, runId, "video.status")))?.trim() : undefined;
    const render: ProjectRender = { ...info.span, framesRendered: frames.length, framesDownloaded: 0, downloadsPending: false, outDir, video: info.video };
    if (info.span) render.framesTotal = Math.floor((info.span.end - info.span.start) / info.span.step) + 1;
    if (videoStatus?.startsWith("failed")) render.videoFailure = videoStatus.slice("failed".length).trim() || "unknown error";
    else if (done && info.video && videoStatus !== "done") render.videoFailure = "the machine didn't make it";

    if (videoStatus === "done") {
      const [file] = await storage.list(this.#runKey(projectId, runId, "video/"));
      if (file) {
        const { complete } = await this.#download(projectId, runId, [file], () => join(outDir, basename(file.key)), downloadBy);
        if (complete) render.videoFile = join(outDir, basename(file.key));
        else render.downloadsPending = true;
      } else render.videoFailure = "the video is missing from storage";
    }
    if (!info.video || render.videoFailure) {
      const { inPlace, complete } = await this.#download(projectId, runId, frames, (file) => join(outDir, basename(file.key)), downloadBy);
      render.framesDownloaded = inPlace;
      render.downloadsPending = !complete;
    }
    return render;
  }

  /** Downloads what isn't here yet, until `downloadBy`. A local failure says so, instead of failing the run. */
  #download(projectId: string, runId: string, files: StoredFile[], targetOf: (file: StoredFile) => string, downloadBy: number | undefined) {
    return downloadFiles(this.#deps.storage, files, targetOf, {
      clock: this.#clock,
      deadline: downloadBy,
      failure: (file, target, error) =>
        new CloudError(
          "download-failed",
          `The machine finished ${basename(file.key)}, but rendr couldn't save it to ${target}: ${errorText(error)} Run \`rendr project status ${projectId} --run ${runId}\` again to retry the download; there's no need to run the step again.`,
        ),
    });
  }

  async #outcome(projectId: string, run: RunRecord, machinesListed?: JobMachineSnapshot[]): Promise<RunOutcome> {
    const { storage } = this.#deps;
    const sceneKey = `projects/${projectId}/scene.blend`;
    // A machine writes its stdout and scene, then its status, and may then switch off. These read in the other
    // order, so whatever an earlier read saw, the later ones see what the machine wrote before it.
    const listed = machinesListed ?? (await this.#deps.machines.list(projectId));
    const live = listed.filter(isLive);
    // A machine the cloud lists as switching off won't start or finish anything: no need to wait for it to go.
    const gone = run.machineId !== undefined && listed.some((machine) => machine.id === run.machineId && !isLive(machine));
    const status = await storage.readVersioned(this.#runKey(projectId, run.id, "status"));
    const statusText = status?.text;
    const [stdout, scenes] = await Promise.all([storage.read(this.#runKey(projectId, run.id, "stdout")), storage.list(sceneKey)]);
    const sceneReady = scenes.some((file) => file.key === sceneKey);
    const on = run.machineId ? live.some((machine) => machine.id === run.machineId) : live.length > 0;
    const age = this.#clock.now() - Date.parse(run.createdAt);
    let { done, ok, failure } = machineOutcome({ status: statusText, machineId: run.machineId, on, age, gone });
    if (done && ok && (run.action === "init" || run.action === "exec") && !sceneReady) [ok, failure] = [false, "the scene is missing from storage"];
    const outcome: RunOutcome = { done, ok, failure, machinesOn: live.length, sceneReady, stdout };
    if (status?.modified) outcome.statusModified = status.modified;
    if (live[0]) outcome.machineType = live[0].type;
    return outcome;
  }

  async #project(id: string): Promise<ProjectRecord> {
    return (await this.#projectVersioned(id)).project;
  }

  /** The project and the version of project.json it was read from. Storage must agree with the id it was asked for. */
  async #projectVersioned(id: string): Promise<{ project: ProjectRecord; version: string }> {
    if (!PROJECT_ID.test(id)) throw new CloudError("no-such-project", `"${id}" isn't a project id.`);
    const stored = await this.#deps.storage.readVersioned(this.#projectKey(id));
    if (!stored) throw new CloudError("no-such-project", `There's no cloud project ${id}.`);
    const project = JSON.parse(stored.text) as ProjectRecord;
    if (project.id !== id || (project.latestRun !== undefined && !RUN_ID.test(project.latestRun))) {
      throw new CloudError("no-such-project", `${this.#projectKey(id)} doesn't describe project ${id}, so rendr won't use it.`);
    }
    return { project, version: stored.version };
  }

  async #run(projectId: string, runId: string): Promise<RunRecord> {
    if (!RUN_ID.test(runId)) throw new CloudError("no-such-project", `"${runId}" isn't a run id.`);
    const text = await this.#deps.storage.read(this.#runKey(projectId, runId, "run.json"));
    if (!text) throw new CloudError("no-such-project", `Project ${projectId} has no run ${runId}.`);
    const run = JSON.parse(text) as RunRecord;
    if (run.id !== runId || run.projectId !== projectId || !ACTIONS.includes(run.action)) {
      throw new CloudError("no-such-project", `${this.#runKey(projectId, runId, "run.json")} doesn't describe run ${runId}, so rendr won't use it.`);
    }
    return run;
  }

  #runIdOf(project: ProjectRecord, runId: string | undefined): string {
    const id = runId ?? project.latestRun;
    if (!id) {
      throw new CloudError(
        "no-such-project",
        `Project ${project.id} has no runs yet, and no scene. Make it with \`rendr project init ${project.id} --yes\`, or upload one from this computer with \`rendr project init ${project.id} --from <file.blend> --yes\`.`,
      );
    }
    return id;
  }

  #newRun(projectId: string, action: ProjectAction, type: MachineType): RunRecord {
    return {
      id: newId(this.#clock, "r"),
      projectId,
      action,
      createdAt: new Date(this.#clock.now()).toISOString(),
      machineType: MACHINES[type].instanceType,
    };
  }

  async #writeRun(run: RunRecord): Promise<void> {
    await this.#deps.storage.write(this.#runKey(run.projectId, run.id, "run.json"), JSON.stringify(run, null, 2));
  }

  #projectKey(projectId: string): string {
    return `projects/${projectId}/project.json`;
  }

  #filesKey(projectId: string): string {
    return `projects/${projectId}/files.json`;
  }

  #runKey(projectId: string, runId: string, name: string): string {
    return `projects/${projectId}/runs/${runId}/${name}`;
  }
}

/** The .blend's size, if it's a .blend this computer can read. A scene is never large enough to need more checks. */
function checkBlend(file: string): number {
  let size: number;
  const head = Buffer.alloc(8);
  try {
    const stats = statSync(file);
    if (!stats.isFile()) throw new CloudError("invalid", `${file} isn't a file. Name the .blend to start the project from.`);
    size = stats.size;
    const handle = openSync(file, "r");
    try {
      readSync(handle, head, 0, head.length, 0);
    } finally {
      closeSync(handle);
    }
  } catch (error) {
    if (error instanceof CloudError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new CloudError("invalid", `There's no file at ${file}.`);
    throw new CloudError("invalid", `Can't read ${file}: ${errorText(error)}`);
  }
  if (!looksLikeBlend(head)) throw new CloudError("invalid", `${file} isn't a .blend file Blender saved.`);
  return size;
}

function cleanName(name: string | undefined): string {
  const cleaned = (name ?? "Untitled").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
  if (!cleaned) throw new CloudError("invalid", "The project name is empty.");
  return cleaned;
}

function isFrame(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_FRAME;
}

/** On, or starting: a machine a step can be handed to. */
function isLive(machine: JobMachineSnapshot): boolean {
  return machine.state === "starting" || machine.state === "running";
}

/** runs/<run>/render.json, as the machine writes it. Anything else counts as not written yet. */
function parseRender(text: string | undefined): { span?: { start: number; end: number; step: number }; video: boolean } {
  try {
    const value = JSON.parse(text ?? "null") as Record<string, unknown> | null;
    if (!value) return { video: false };
    const video = value.video === true;
    const { start, end, step } = value;
    const whole = (part: unknown): part is number => Number.isInteger(part);
    if (whole(start) && whole(end) && whole(step) && step > 0 && end >= start) return { span: { start, end, step }, video };
    return { video };
  } catch {
    return { video: false };
  }
}
