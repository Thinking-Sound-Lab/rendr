import { existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError, errorText, withNote } from "../cloud/errors.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobMachineSnapshot, JobStorage, StoredFile } from "../cloud/machine.ts";
import { launchTarget, machineOutcome, newId, startMachine, waitUntil, type LaunchTarget } from "../cloud/one-machine.ts";
import { cloudFile } from "../cloud/startup-script.ts";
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
  /** True once a machine has saved the scene. */
  sceneReady: boolean;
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
  /** The GPU the project's machine has: the one renders use. */
  machineType: MachineType;
  /** The machine switches itself off after this many minutes without a step. */
  idleStopMinutes: number;
  pollMs?: number;
  /** How long `cancel` waits for the machine to stop the run before deleting the machine. */
  cancelWaitMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 10_000;
const CANCEL_POLL_MS = 2_000;
const DEFAULT_CANCEL_WAIT_MS = 30_000;
const MAX_SCRIPT_CHARS = 1_000_000;
const MAX_FRAME = 1_000_000;
/** Kept in step with PREVIEW_SAMPLES in cloud/project-job.sh. */
const PREVIEW_SAMPLES = 128;
const PROJECT_ID = /^p-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;
const RUN_ID = /^r-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/;
const ACTIONS: readonly ProjectAction[] = ["init", "exec", "preview", "render"];

/** Where a run is, read from storage and the cloud without downloading anything big. */
interface RunOutcome {
  done: boolean;
  ok: boolean;
  failure?: string;
  machinesOn: number;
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

  /** What a step would cost. Starts nothing. */
  plan(action: ProjectAction): ProjectPlan {
    const spec = MACHINES[this.#options.machineType];
    const idle = this.#options.idleStopMinutes;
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
          "`rendr project status` downloads them. Render a few frames first to see how long one takes.",
      );
    }
    return { action, machineType: spec.instanceType, gpu: spec.gpu, usdPerHour: spec.onDemandUsdPerHour, idleStopMinutes: idle, notes };
  }

  /**
   * Create a project and have its machine save an empty scene. With `projectId`, make the scene of a project whose
   * init didn't save one, instead of creating another project.
   */
  async init(name?: string, onProgress: (message: string) => void = () => {}, projectId?: string): Promise<{ projectId: string; runId: string }> {
    if (projectId) return this.#step(projectId, "init", {}, onProgress);
    const spec = MACHINES[this.#options.machineType];
    const project: ProjectRecord = {
      id: newId(this.#clock, "p"),
      name: cleanName(name),
      createdAt: new Date(this.#clock.now()).toISOString(),
      scene: "scene.blend",
      machineType: spec.instanceType,
      usdPerHour: spec.onDemandUsdPerHour,
    };
    const target = await this.#target();
    const run = this.#newRun(project.id, "init");
    await this.#writeRun(run);
    project.latestRun = run.id;
    if (!(await this.#deps.storage.writeIf(this.#projectKey(project.id), JSON.stringify(project, null, 2), undefined))) {
      throw new CloudError("busy", "Another project got the same id at the same moment. Try again.");
    }
    try {
      await this.#launch(project.id, run, target, onProgress);
    } catch (error) {
      throw withNote(error, `Project ${project.id} was created without a scene. Once that's fixed, make its scene with \`rendr project init ${project.id} --yes\`.`);
    }
    return { projectId: project.id, runId: run.id };
  }

  /** Run `script` in headless Blender on the project's scene, then save it. */
  async exec(projectId: string, script: string, onProgress: (message: string) => void = () => {}): Promise<{ projectId: string; runId: string }> {
    if (script.trim() === "" || script.includes("\0") || script.length > MAX_SCRIPT_CHARS) {
      throw new CloudError("invalid", "The Blender script must be non-empty text of at most 1 MB, with no null bytes.");
    }
    return this.#step(projectId, "exec", { files: { "script.py": script } }, onProgress);
  }

  /** Render one frame of the project's scene on the GPU and, once followed, download the PNG. */
  async preview(projectId: string, frame?: number, onProgress: (message: string) => void = () => {}): Promise<{ projectId: string; runId: string }> {
    if (frame !== undefined && !isFrame(frame)) throw new CloudError("invalid", `Frame ${frame} isn't a frame rendr can preview.`);
    return this.#step(projectId, "preview", { frame }, onProgress);
  }

  /** Render the scene's frames, or `frames`, on the project's GPU machine. Followed, they download as they're written. */
  async render(projectId: string, frames?: FrameSpan, onProgress: (message: string) => void = () => {}): Promise<{ projectId: string; runId: string }> {
    const badStep = frames?.step !== undefined && (!Number.isInteger(frames.step) || frames.step < 1);
    if (frames && (!isFrame(frames.start) || !isFrame(frames.end) || frames.end < frames.start || badStep)) {
      throw new CloudError("invalid", `Frames ${frames.start}-${frames.end} aren't frames rendr can render. Name a start and an end from 0 up, start first.`);
    }
    return this.#step(projectId, "render", { frames }, onProgress);
  }

  /**
   * Read the run's result, downloading a finished preview or a render's frames. Checks again until the run is done
   * or `waitMs` runs out. With no run id, follows the project's latest run. `out` is the preview's file, or the
   * folder a render's frames and video go to.
   */
  async follow(projectId: string, options: { runId?: string; waitMs?: number; out?: string } = {}): Promise<ProjectRun> {
    const project = await this.#project(projectId);
    const run = await this.#run(projectId, this.#runIdOf(project, options.runId));
    const deadline = this.#clock.now() + (options.waitMs ?? 0);
    for (;;) {
      const result = await this.#check(project, run, options.out);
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
    const run = await this.#run(projectId, this.#runIdOf(project, runId));
    const status = () => storage.read(this.#runKey(projectId, run.id, "status"));
    const result: ProjectCancel = { projectId, runId: run.id, action: run.action, machines: [], alreadyDone: false };
    if (finished(await status())) return { ...result, alreadyDone: true };

    await storage.write(this.#runKey(projectId, run.id, "cancel"), "cancel");
    const deadline = this.#clock.now() + (this.#options.cancelWaitMs ?? DEFAULT_CANCEL_WAIT_MS);
    do {
      if (finished(await status())) return result;
    } while (await waitUntil(this.#clock, deadline, CANCEL_POLL_MS));

    // The machine didn't stop the run (it hadn't started it, or it's stuck): delete it.
    const machines = run.machineId ? await this.#deleteMachines(projectId, (machine) => machine.id === run.machineId) : [];
    await this.#fail(run, "cancelled");
    return { ...result, machines };
  }

  /** Switch the project's GPU machine off now, cancelling a run that's still going. The scene is kept. */
  async stop(projectId: string): Promise<ProjectStop> {
    const project = await this.#project(projectId);
    const result: ProjectStop = { projectId, machines: await this.#deleteMachines(projectId, () => true) };
    if (project.latestRun) {
      const run = await this.#run(projectId, project.latestRun);
      if (!finished(await this.#deps.storage.read(this.#runKey(projectId, run.id, "status")))) {
        await this.#fail(run, "cancelled");
        result.cancelledRun = run.id;
      }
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

  /** A step on an existing project: on its machine if one is on, or on a new one. */
  async #step(
    projectId: string,
    action: ProjectAction,
    extra: { files?: Record<string, string>; frame?: number; frames?: FrameSpan },
    onProgress: (message: string) => void,
  ): Promise<{ projectId: string; runId: string }> {
    const [on] = await this.#liveMachines(projectId);
    // Checked before the run is recorded, so a missing image or firewall leaves nothing behind.
    const target = on ? undefined : await this.#target();
    const run = this.#newRun(projectId, action);
    if (extra.frame !== undefined) run.frame = extra.frame;
    if (extra.frames) run.frames = extra.frames;
    if (on) run.machineId = on.id;
    await this.#begin(run, extra.files ?? {});
    if (on) onProgress(`Using ${on.id}, the project's GPU machine, which is already on`);
    else await this.#launch(projectId, run, target!, onProgress);
    return { projectId, runId: run.id };
  }

  /**
   * Records `run` as the project's latest, if the latest run is done and the scene is (or, for init, isn't) there.
   * The check and the write are one step: project.json is replaced only if it hasn't changed since it was read, so
   * of two steps started at once, one is refused. The run and its files are written first: a machine starts on a
   * run as soon as the project names it.
   */
  async #begin(run: RunRecord, files: Record<string, string>): Promise<void> {
    const { storage } = this.#deps;
    const projectId = run.projectId;
    const { project, version } = await this.#projectVersioned(projectId);
    let latest: { run: RunRecord; outcome: RunOutcome } | undefined;
    if (project.latestRun) {
      const previous = await this.#run(projectId, project.latestRun);
      const outcome = await this.#outcome(projectId, previous);
      if (!outcome.done) {
        throw new CloudError(
          "busy",
          `Project ${projectId} is still running ${previous.action} (${previous.id}). Check \`rendr project status ${projectId}\` and wait until it finishes, or stop it with \`rendr project cancel ${projectId}\`.`,
        );
      }
      latest = { run: previous, outcome };
    }
    const sceneReady = latest?.outcome.sceneReady ?? (await this.#sceneExists(projectId));
    if (run.action === "init" && sceneReady) {
      throw new CloudError("invalid", `Project ${projectId} already has a scene. Change it with \`rendr project exec ${projectId}\`.`);
    }
    if (run.action !== "init" && !sceneReady) {
      const why = latest ? ` Its last run (${latest.run.action} ${latest.run.id}) ended without saving one${latest.outcome.failure ? `: ${latest.outcome.failure}` : ""}.` : "";
      throw new CloudError("scene-not-ready", `Project ${projectId} has no scene.${why} Make it with \`rendr project init ${projectId} --yes\`.`);
    }

    await this.#writeRun(run);
    for (const [name, text] of Object.entries(files)) await storage.write(this.#runKey(projectId, run.id, name), text);
    if (!(await storage.writeIf(this.#projectKey(projectId), JSON.stringify({ ...project, latestRun: run.id }, null, 2), version))) {
      throw new CloudError("busy", `Another step of project ${projectId} started at the same moment. Check \`rendr project status ${projectId}\` and try again once it finishes.`);
    }
  }

  /** Starts a GPU machine for the project and hands it `run`. */
  async #launch(projectId: string, run: RunRecord, target: LaunchTarget, onProgress: (message: string) => void): Promise<void> {
    const { storage, machines, alarm } = this.#deps;
    const spec = MACHINES[this.#options.machineType];
    onProgress(`Starting the project's GPU machine, a ${spec.instanceType}`);
    let machineId: string;
    try {
      // Its Blender side for previews and renders, shared with render machines: too big to go in its script.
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
      await this.#fail(run, `its machine didn't start: ${errorText(error)}`);
      throw error;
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

  #target(): Promise<LaunchTarget> {
    return launchTarget(this.#deps, MACHINES[this.#options.machineType].instanceType);
  }

  /** The project's machines that are on, or starting: the ones a step can be handed to. */
  async #liveMachines(projectId: string): Promise<JobMachineSnapshot[]> {
    return (await this.#deps.machines.list(projectId)).filter((machine) => machine.state === "starting" || machine.state === "running");
  }

  async #deleteMachines(projectId: string, which: (machine: JobMachineSnapshot) => boolean): Promise<string[]> {
    const { machines, alarm } = this.#deps;
    const doomed = (await machines.list(projectId)).filter(which);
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

  async #check(project: ProjectRecord, run: RunRecord, out?: string): Promise<ProjectRun> {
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
      render = await this.#followRender(project.id, run.id, outcome.done, out ?? join(homedir(), ".rendr", "projects", project.id, run.id));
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
      usdPerHour: MACHINES[this.#options.machineType].onDemandUsdPerHour,
      idleStopMinutes: this.#options.idleStopMinutes,
    };
    if (outcome.stdout !== undefined) result.stdout = outcome.stdout.slice(-32_000);
    if (image) result.image = image;
    if (render) result.render = render;
    if (failure) result.failure = failure;
    return result;
  }

  /** False when the machine saved no preview. Skips the download when `target` already has it. */
  async #downloadPreview(projectId: string, runId: string, target: string): Promise<boolean> {
    const key = this.#runKey(projectId, runId, "preview.png");
    const file = (await this.#deps.storage.list(key)).find((stored) => stored.key === key);
    if (!file) return false;
    await this.#download(projectId, runId, file, target);
    return true;
  }

  /**
   * A render's frames, downloaded as they arrive. For a scene that saves a video, only the video downloads, once
   * it's made; if making it failed, the frames do.
   */
  async #followRender(projectId: string, runId: string, done: boolean, outDir: string): Promise<ProjectRender> {
    const { storage } = this.#deps;
    const info = parseRender(await storage.read(this.#runKey(projectId, runId, "render.json")));
    const frames = await storage.list(this.#runKey(projectId, runId, "frames/"));
    const videoStatus = info.video ? (await storage.read(this.#runKey(projectId, runId, "video.status")))?.trim() : undefined;
    const render: ProjectRender = { ...info.span, framesRendered: frames.length, framesDownloaded: 0, outDir, video: info.video };
    if (info.span) render.framesTotal = Math.floor((info.span.end - info.span.start) / info.span.step) + 1;
    if (videoStatus?.startsWith("failed")) render.videoFailure = videoStatus.slice("failed".length).trim() || "unknown error";
    else if (done && info.video && videoStatus !== "done") render.videoFailure = "the machine didn't make it";

    if (videoStatus === "done") {
      for (const file of await storage.list(this.#runKey(projectId, runId, "video/"))) {
        render.videoFile = join(outDir, basename(file.key));
        await this.#download(projectId, runId, file, render.videoFile);
      }
      if (!render.videoFile) render.videoFailure = "the video is missing from storage";
    }
    if (!info.video || render.videoFailure) {
      for (const file of frames) await this.#download(projectId, runId, file, join(outDir, basename(file.key)));
      render.framesDownloaded = frames.length;
    }
    return render;
  }

  /** Downloads `file` to `target` unless it's already there. A local failure says so, instead of failing the run. */
  async #download(projectId: string, runId: string, file: StoredFile, target: string): Promise<void> {
    if (existsSync(target) && statSync(target).size === file.size) return;
    try {
      mkdirSync(dirname(target), { recursive: true });
      await this.#deps.storage.download(file.key, target);
    } catch (error) {
      throw new CloudError(
        "download-failed",
        `The machine finished ${basename(file.key)}, but rendr couldn't save it to ${target}: ${errorText(error)} Run \`rendr project status ${projectId} --run ${runId}\` again to retry the download; there's no need to run the step again.`,
      );
    }
  }

  async #outcome(projectId: string, run: RunRecord): Promise<RunOutcome> {
    const { storage } = this.#deps;
    const sceneKey = `projects/${projectId}/scene.blend`;
    // A machine writes its stdout and scene, then its status, and may then switch off. These read in the other
    // order, so whatever an earlier read saw, the later ones see what the machine wrote before it.
    const live = await this.#liveMachines(projectId);
    const statusText = await storage.read(this.#runKey(projectId, run.id, "status"));
    const [stdout, listed] = await Promise.all([storage.read(this.#runKey(projectId, run.id, "stdout")), storage.list(sceneKey)]);
    const sceneReady = listed.some((file) => file.key === sceneKey);
    const on = run.machineId ? live.some((machine) => machine.id === run.machineId) : live.length > 0;
    const age = this.#clock.now() - Date.parse(run.createdAt);
    let { done, ok, failure } = machineOutcome({ status: statusText, machineId: run.machineId, on, age });
    if (done && ok && (run.action === "init" || run.action === "exec") && !sceneReady) [ok, failure] = [false, "the scene is missing from storage"];
    return { done, ok, failure, machinesOn: live.length, sceneReady, stdout };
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
    if (!id) throw new CloudError("no-such-project", `Project ${project.id} has no runs yet.`);
    return id;
  }

  #newRun(projectId: string, action: ProjectAction): RunRecord {
    return {
      id: newId(this.#clock, "r"),
      projectId,
      action,
      createdAt: new Date(this.#clock.now()).toISOString(),
      machineType: MACHINES[this.#options.machineType].instanceType,
    };
  }

  async #writeRun(run: RunRecord): Promise<void> {
    await this.#deps.storage.write(this.#runKey(run.projectId, run.id, "run.json"), JSON.stringify(run, null, 2));
  }

  #projectKey(projectId: string): string {
    return `projects/${projectId}/project.json`;
  }

  #runKey(projectId: string, runId: string, name: string): string {
    return `projects/${projectId}/runs/${runId}/${name}`;
  }
}

function cleanName(name: string | undefined): string {
  const cleaned = (name ?? "Untitled").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
  if (!cleaned) throw new CloudError("invalid", "The project name is empty.");
  return cleaned;
}

function isFrame(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_FRAME;
}

function finished(status: string | undefined): boolean {
  const text = status?.trim();
  return text === "done" || Boolean(text?.startsWith("failed"));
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
