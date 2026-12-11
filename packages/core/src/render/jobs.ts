import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";

import type { ScenePacker } from "../blender/pack.ts";
import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import { withOtherMachines } from "../cloud/capacity.ts";
import { downloadFiles } from "../cloud/downloads.ts";
import { cloudFile } from "../cloud/startup-script.ts";
import type { DefaultNetwork, IdleAlarm, ImageStore, JobMachines, JobStorage } from "../cloud/machine.ts";
import { launchTarget, machineOutcome, newId, startMachine, waitUntil } from "../cloud/one-machine.ts";
import type { SceneCheck } from "../scene/check-file.ts";
import type { VideoOutput } from "../scene/report.ts";
import { listUploadFiles, uploadRoots } from "../scene/uploads.ts";
import { megabytes } from "../units.ts";
import { estimateRange, estimateRender, measureFrameTimes, TEST_FRAMES, type Estimate, type FrameTimes, type MachineTimes } from "./estimate.ts";
import { jobScript } from "./job-script.ts";
import { knownFrameTimes, renderTimesKey, type RenderTimes } from "./times.ts";

export interface FrameRange {
  start: number;
  end: number;
  step: number;
}

/** The frames one machine renders: start to end, every `step`th. */
export interface Chunk {
  start: number;
  end: number;
  frames: number;
}

export interface RenderRequest {
  check: SceneCheck;
  /** Defaults to the scene's own range. */
  frames?: { start: number; end: number };
  /** Defaults to what the estimate picks. */
  machines?: number;
  /** Where frames, or the video, are downloaded. Defaults to renders/<scene file name>/ beside the scene. */
  outDir?: string;
  /**
   * Time the scene instead: render TEST_FRAMES frames spread across the range on one machine, as frames, into
   * a test/ folder. Later estimates for the scene use the times it measures.
   */
  test?: boolean;
}

export interface RenderPlan {
  file: string;
  scene: string;
  engine: string;
  frames: FrameRange;
  frameCount: number;
  chunks: Chunk[];
  machineType: MachineType;
  gpu: string;
  usdPerHour: number;
  /** How long frames take: measured by an earlier render of the scene, or a guessed range. */
  times: FrameTimes;
  /** At the slow end of the times; `estimateLow` is at the fast end, the same when they're measured. */
  estimate: Estimate;
  estimateLow: Estimate;
  /** What timing the scene first would cost (a test); null for a test, or when the times are measured. */
  testCostUsd: number | null;
  test: boolean;
  outDir: string;
  /** The scene saves a video: machines render PNG frames, and the last one to finish joins them into it. */
  video: VideoOutput | null;
  /** Files that go up beside the packed scene, relative to its folder. */
  uploads: string[];
  notes: string[];
  /** Where the times this render measures are remembered. */
  timesKey: string;
}

/** What rendr keeps about a job, in its folder in storage (job.json). */
export interface JobRecord {
  id: string;
  file: string;
  scene: string;
  createdAt: string;
  frames: FrameRange;
  frameCount: number;
  machineType: string;
  usdPerHour: number;
  chunks: Array<Chunk & { machineId?: string }>;
  outDir: string;
  /** The job makes a video from its frames. Missing in jobs from before rendr made videos. */
  video?: boolean;
  /** Where the times it measures are remembered (see RenderTimes). Missing in jobs from before rendr timed frames. */
  timesKey?: string;
  test?: boolean;
}

export type ChunkState = "starting" | "rendering" | "done" | "failed";
export type VideoState = "waiting" | "encoding" | "done" | "failed";

export interface JobProgress {
  id: string;
  file: string;
  /** A test, timing the scene. */
  test: boolean;
  /** Every chunk has finished, well or not, and so has the video if the job makes one. */
  done: boolean;
  /** Done and everything worked: the video is downloaded, or, without one, every frame is. */
  ok: boolean;
  frameCount: number;
  /** Frames in storage so far. */
  framesRendered: number;
  /** Frames in outDir. A job that makes a video downloads just the video, unless the video fails. */
  framesDownloaded: number;
  /** Frames or the video are ready but not downloaded yet, because this call ran out of time. The next one gets them. */
  downloadsPending: boolean;
  chunks: Array<Chunk & { state: ChunkState; failure?: string; machineId?: string }>;
  /** For a job that makes a video; `file` is where it was downloaded. */
  video?: { state: VideoState; file?: string; failure?: string };
  machinesOn: number;
  outDir: string;
}

export interface RenderJobsDeps {
  machines: JobMachines;
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall" | "storageRoute">;
  storage: JobStorage;
  alarm: IdleAlarm;
  packer: ScenePacker;
  times: RenderTimes;
}

export interface RenderJobsOptions {
  machineType: MachineType;
  vcpuQuota: number;
  idleStopMinutes: number;
  pollMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 10_000;
/** However short the wait, following a job downloads for this long. */
const DOWNLOAD_BUDGET_MS = 60_000;

/**
 * Renders a scene on GPU machines started from rendr's image: packs and uploads the scene, starts one
 * machine per chunk of frames (or as many as AWS has free, which share the frames), and downloads frames as
 * they arrive. For a scene that saves a video, the last machine to finish joins the frames into it, and only
 * the video is downloaded. Machines delete themselves when done, and record how long their frames took, so
 * the next estimate for the scene is measured.
 */
export class RenderJobs {
  #deps: RenderJobsDeps;
  #options: RenderJobsOptions;
  #pollMs: number;
  #clock: Clock;

  constructor(deps: RenderJobsDeps, options: RenderJobsOptions) {
    this.#deps = deps;
    this.#options = options;
    this.#pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.#clock = options.clock ?? systemClock;
  }

  /** What a render would do and cost. Reads the scene's folder, nothing in the cloud. */
  plan(request: RenderRequest): RenderPlan {
    const { report, readyToRender } = request.check;
    const file = resolve(report.file);
    if (!readyToRender) {
      throw new CloudError("scene-not-ready", `${basename(file)} isn't ready for a cloud render. Run \`rendr check "${file}"\` to see what to fix.`);
    }

    const step = report.frameStep;
    const start = request.frames?.start ?? report.frameStart;
    const end = request.frames?.end ?? report.frameEnd;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
      throw new CloudError("scene-not-ready", `Frames ${start}–${end} aren't a range rendr can render.`);
    }
    const notes: string[] = [];
    const test = request.test === true;
    let frames: FrameRange = { start, end, step };
    let frameCount = Math.floor((end - start) / step) + 1;
    if (test) {
      // Frames from across the range: the busy parts of a scene count as much as the quiet ones.
      const gap = Math.max(1, Math.floor((frameCount - 1) / (TEST_FRAMES - 1)));
      frameCount = Math.min(TEST_FRAMES, frameCount);
      frames = { start, end: start + (frameCount - 1) * gap * step, step: gap * step };
      notes.push(`A test: ${frameCount} frames from ${start}–${end}, on one machine, to time them. Later estimates for this scene use what it measures.`);
    }

    const { machineType, vcpuQuota } = this.#options;
    const spec = MACHINES[machineType];
    const maxMachines = Math.floor(vcpuQuota / spec.vcpus);
    const times = knownFrameTimes(this.#deps.times, report, machineType);
    let machines = test ? 1 : (request.machines ?? estimateRange({ frames: frameCount, machine: machineType, vcpuQuota, times }).high.machines);
    if (!Number.isInteger(machines) || machines < 1 || machines > maxMachines) {
      throw new CloudError("quota", `rendr runs 1 to ${maxMachines} ${machineType} machines at once for one account, not ${machines}. Ask for ${maxMachines} or fewer.`);
    }
    if (machines > 1 && report.simulations.some((sim) => sim.baked === false)) {
      machines = 1;
      notes.push("The scene has an unbaked simulation, so one machine renders every frame and the motion matches.");
    }
    machines = Math.min(machines, frameCount);
    const { low, high } = estimateRange({ frames: frameCount, machine: machineType, vcpuQuota, machines, times });
    const timeFirst = test || times.measured ? null : estimateRender({ frames: Math.min(TEST_FRAMES, frameCount), secondsPerFrame: times.high, startupMinutes: times.startupMinutes, machine: machineType, vcpuQuota, machines: 1 });

    const folder = dirname(file);
    const renders = join(folder, "renders", basename(file, extname(file)));
    return {
      file,
      scene: report.scene,
      engine: report.engine,
      frames,
      frameCount,
      chunks: splitFrames(frames.start, frames.step, frameCount, machines),
      machineType,
      gpu: spec.gpu,
      usdPerHour: spec.usdPerHour,
      times,
      estimate: high,
      estimateLow: low,
      testCostUsd: timeFirst?.costUsd ?? null,
      test,
      outDir: resolve(request.outDir ?? (test ? join(renders, "test") : renders)),
      // A test only times frames.
      video: test ? null : report.video,
      uploads: listUploadFiles(folder, uploadRoots(report).inside),
      notes,
      timesKey: renderTimesKey(report, machineType),
    };
  }

  /**
   * Pack and upload the scene, then start the machines. If AWS has fewer free than planned, the ones it gives
   * share the frames: slower, but about the same cost. Returns the job's id.
   */
  async start(plan: RenderPlan, onProgress: (message: string) => void = () => {}): Promise<string> {
    const { storage, machines, alarm, packer, network } = this.#deps;
    const { machineType, idleStopMinutes } = this.#options;
    // Neither offered here nor free anywhere: the error lists the GPU types to pick from instead.
    const target = await launchTarget(this.#deps, machineType).catch(async (error: unknown) => {
      throw await withOtherMachines(error, network, machineType);
    });
    const { address } = target;

    const id = newId(this.#clock);
    const folder = `jobs/${id}`;
    const work = mkdtempSync(join(tmpdir(), "rendr-pack-"));
    try {
      onProgress("Packing the scene");
      const packed = join(work, basename(plan.file));
      for (const note of await packer.pack(plan.file, packed)) onProgress(note);
      onProgress(`Uploading the scene (${megabytes(statSync(packed).size)})`);
      await storage.upload(`${folder}/scene/scene.blend`, packed);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    const files = plan.uploads.map((path, index) => ({ key: `scene/files/${index}`, path }));
    if (files.length) onProgress(`Uploading ${files.length} file${files.length === 1 ? "" : "s"} Blender can't pack`);
    for (const { key, path } of files) await storage.upload(`${folder}/${key}`, join(dirname(plan.file), path));
    await storage.write(`${folder}/scene/manifest.json`, JSON.stringify({ blend: basename(plan.file), files }));
    // The machines' Blender side, shared with project machines. Too big to go in their startup script.
    await storage.write(`${folder}/render-blender.py`, cloudFile("render-blender.py"));

    const video = plan.video !== null;
    const record: JobRecord = {
      id,
      file: plan.file,
      scene: plan.scene,
      createdAt: new Date(this.#clock.now()).toISOString(),
      frames: plan.frames,
      frameCount: plan.frameCount,
      machineType,
      usdPerHour: plan.usdPerHour,
      chunks: plan.chunks.map((chunk) => ({ ...chunk })),
      outDir: plan.outDir,
      video,
      timesKey: plan.timesKey,
      test: plan.test,
    };
    // Saved after each machine starts, so if rendr itself is stopped part way, the job can still be followed or cancelled.
    const save = () => storage.write(`${folder}/job.json`, JSON.stringify(record, null, 2));
    await save();
    const planned = record.chunks.length;
    const started: string[] = [];
    let shortBecause = "";
    try {
      for (const [index, chunk] of record.chunks.entries()) {
        // Machine n renders chunk n of chunks.json, written below once rendr knows how many machines it has.
        const startupScript = jobScript({ jobUrl: `${address}/${folder}`, chunk: index, video });
        let machineId: string;
        try {
          // With its backstop alarm, or not at all.
          machineId = await startMachine({ machines, alarm }, { target, machineType, jobId: id, startupScript, idleStopMinutes });
        } catch (error) {
          // AWS is out of these machines, or the account is at rendr's limit: the ones that started share the frames.
          const short = error instanceof CloudError && (error.code === "no-capacity" || error.code === "quota");
          if (short && started.length > 0) {
            shortBecause = error.code === "quota" ? "rendr's limit for one account" : "AWS's free machines";
            break;
          }
          throw await withOtherMachines(error, network, machineType);
        }
        chunk.machineId = machineId;
        started.push(machineId);
        await save();
        onProgress(`Started ${machineId} (${started.length} of ${planned})`);
      }
      if (started.length < planned) {
        record.chunks = splitFrames(plan.frames.start, plan.frames.step, plan.frameCount, started.length).map((chunk, index) => ({ ...chunk, machineId: started[index] }));
        await save();
        const who = started.length === 1 ? "that machine renders" : `those ${started.length} share`;
        onProgress(
          `Only ${started.length} of the ${planned} ${machineType} machines could start (${shortBecause}), so ${who} all ${plan.frameCount} frames. It takes longer, for about the same cost.`,
        );
      }
      const shares = record.chunks.map((chunk) => [chunk.start, chunk.end]);
      await storage.write(`${folder}/chunks.json`, JSON.stringify({ ...plan.frames, chunks: shares }));
    } catch (error) {
      // Without its frames to render, or its backstops, a machine would only cost money. Each is deleted even if
      // another can't be, and the error that stopped the start is the one reported.
      const left: string[] = [];
      for (const machineId of started) {
        try {
          await machines.remove(machineId);
        } catch {
          left.push(machineId);
        }
        await alarm.remove(machineId).catch(() => {});
      }
      if (left.length) {
        onProgress(`Couldn't delete ${left.join(", ")}: ${left.length === 1 ? "it switches itself" : "they switch themselves"} off after ${this.#options.idleStopMinutes} minutes with nothing to do.`);
      } else if (started.length) {
        onProgress(`Deleted the ${started.length === 1 ? "machine" : `${started.length} machines`} already started, so nothing is left running.`);
      }
      throw error;
    }
    // Housekeeping for machines that have switched themselves off since; it doesn't matter if it fails.
    await alarm.prune().catch(() => {});
    return id;
  }

  /**
   * Download what's ready (the frames rendered so far, or the video once it's made) and report progress,
   * checking again until the job is done or `waitMs` runs out. Safe to call any number of times, from any process.
   */
  async follow(id: string, onProgress: (message: string) => void = () => {}, options: { waitMs?: number; outDir?: string } = {}): Promise<JobProgress> {
    const job = await this.#job(id);
    const outDir = resolve(options.outDir ?? job.outDir);
    mkdirSync(outDir, { recursive: true });
    const began = this.#clock.now();
    const deadline = began + (options.waitMs ?? 0);
    // Downloads stop with the wait too (or after a minute, without one), so a call returns in time however many
    // frames there are; the next call carries on.
    const downloadBy = Math.max(deadline, began + DOWNLOAD_BUDGET_MS);
    let reported = "";
    for (;;) {
      const progress = await this.#check(job, outDir, downloadBy);
      const line = progressLine(progress);
      if (line !== reported) {
        onProgress(line);
        reported = line;
      }
      if (progress.done) {
        // The machines delete themselves; their backstop alarms are rendr's to delete.
        for (const chunk of job.chunks) if (chunk.machineId) await this.#deps.alarm.remove(chunk.machineId);
        await this.#learnTimes(job).catch(() => {});
        return progress;
      }
      if (!(await waitUntil(this.#clock, deadline, this.#pollMs))) return progress;
    }
  }

  /** Delete the job's machines. Frames already rendered stay in storage. Returns the deleted machines. */
  async cancel(id: string): Promise<string[]> {
    await this.#job(id);
    const machines = await this.#deps.machines.list(id);
    for (const machine of machines) {
      await this.#deps.machines.remove(machine.id);
      await this.#deps.alarm.remove(machine.id);
    }
    return machines.map((machine) => machine.id);
  }

  /** Remembers how long the job's frames took, from what its machines recorded, for the next estimate. */
  async #learnTimes(job: JobRecord): Promise<void> {
    const { storage, times } = this.#deps;
    if (!job.timesKey || times.get(job.timesKey)?.jobId === job.id) return;
    const recorded = await Promise.all(job.chunks.map((_, index) => storage.read(`jobs/${job.id}/chunks/${index}.times`)));
    const measured = measureFrameTimes(recorded.flatMap(machineTimes));
    if (measured) times.record(job.timesKey, { ...measured, jobId: job.id, measuredAt: new Date(this.#clock.now()).toISOString() });
  }

  async #job(id: string): Promise<JobRecord> {
    if (!/^[a-z0-9-]+$/.test(id)) throw new CloudError("no-such-job", `"${id}" isn't a render job id.`);
    const text = await this.#deps.storage.read(`jobs/${id}/job.json`);
    if (!text) throw new CloudError("no-such-job", `There's no render job ${id}. Jobs are kept for 7 days.`);
    return JSON.parse(text) as JobRecord;
  }

  async #check(job: JobRecord, outDir: string, downloadBy: number): Promise<JobProgress> {
    const { storage, machines } = this.#deps;
    const folder = `jobs/${job.id}`;
    // Machines first: one that has gone wrote its last status before going, so the reads below see it.
    const live = (await machines.list(job.id)).filter((machine) => machine.state !== "stopping");
    const [frames, states, videoStatus] = await Promise.all([
      storage.list(`${folder}/frames/`),
      Promise.all(job.chunks.map((_, index) => storage.read(`${folder}/chunks/${index}.status`))),
      job.video ? storage.read(`${folder}/video.status`) : undefined,
    ]);

    const age = this.#clock.now() - Date.parse(job.createdAt);
    const chunks = job.chunks.map((chunk, index) => {
      const status = states[index];
      const on = live.some((machine) => machine.id === chunk.machineId);
      const outcome = machineOutcome({ status, machineId: chunk.machineId, on, age });
      const state: ChunkState = outcome.done ? (outcome.ok ? "done" : "failed") : status?.trim() === "rendering" ? "rendering" : "starting";
      return { ...chunk, state, failure: outcome.failure };
    });
    const chunksDone = chunks.every((chunk) => chunk.state === "done" || chunk.state === "failed");
    const chunksOk = chunks.every((chunk) => chunk.state === "done");

    let pending = false;
    let video: JobProgress["video"];
    if (job.video) {
      const status = videoStatus?.trim();
      if (!chunksDone) video = { state: "waiting" };
      else if (!chunksOk) video = { state: "failed", failure: "not every frame rendered" };
      else if (status === "done") {
        const file = await this.#downloadVideo(folder, outDir, downloadBy);
        // Made, but not all downloaded yet: it isn't done until it's here.
        if (file === "pending") [video, pending] = [{ state: "done" }, true];
        else video = file ? { state: "done", file } : { state: "failed", failure: "the video is missing from storage" };
      } else if (status?.startsWith("failed")) video = { state: "failed", failure: failedReason(status) };
      else if (live.length) video = { state: status === "encoding" ? "encoding" : "waiting" };
      else video = { state: "failed", failure: "its machine switched off before the video was made" };
    }

    // Without the video, the frames are what the user gets.
    const downloadFrames = !job.video || video?.state === "failed";
    let downloaded = 0;
    if (downloadFrames) {
      const result = await downloadFiles(storage, frames, (frame) => join(outDir, basename(frame.key)), { clock: this.#clock, deadline: downloadBy });
      downloaded = result.inPlace;
      pending ||= !result.complete;
    }

    // Done once what the user gets is here: the video, or the frames.
    const done = chunksDone && !pending && (!video || video.state === "done" || video.state === "failed");
    return {
      id: job.id,
      file: job.file,
      test: job.test === true,
      done,
      ok: done && chunksOk && (video ? video.state === "done" : frames.length >= job.frameCount),
      frameCount: job.frameCount,
      framesRendered: frames.length,
      framesDownloaded: downloaded,
      downloadsPending: pending,
      chunks,
      video,
      machinesOn: live.length,
      outDir,
    };
  }

  /** Downloads the job's video into outDir. Returns its path, or undefined if storage has none. */
  async #downloadVideo(folder: string, outDir: string, downloadBy: number): Promise<string | "pending" | undefined> {
    const [file] = await this.#deps.storage.list(`${folder}/video/`);
    if (!file) return undefined;
    const target = join(outDir, basename(file.key));
    const { complete } = await downloadFiles(this.#deps.storage, [file], () => target, { clock: this.#clock, deadline: downloadBy });
    return complete ? target : "pending";
  }

}

/** Contiguous runs of frames, as even as possible: machines keep each frame's neighbours, which helps caches. */
export function splitFrames(start: number, step: number, frames: number, machines: number): Chunk[] {
  const chunks: Chunk[] = [];
  let first = start;
  for (let index = 0; index < machines; index++) {
    const count = Math.floor(frames / machines) + (index < frames % machines ? 1 : 0);
    chunks.push({ start: first, end: first + (count - 1) * step, frames: count });
    first += count * step;
  }
  return chunks;
}

/** A machine's chunks/<n>.times, if it holds what render-job.sh writes. */
function machineTimes(text: string | undefined): MachineTimes[] {
  const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
  try {
    const value = JSON.parse(text ?? "null") as Record<string, unknown> | null;
    if (!value || !isTime(value.started) || !Array.isArray(value.frames)) return [];
    return [{ booted: isTime(value.booted) ? value.booted : null, started: value.started, frames: value.frames.filter(isTime).sort((a, b) => a - b) }];
  } catch {
    return [];
  }
}

/** "failed <reason>" → the reason. */
function failedReason(status: string): string {
  return status.slice("failed".length).trim() || "unknown error";
}

/** One line about where the job is, for progress messages. */
function progressLine(progress: JobProgress): string {
  const { video } = progress;
  if (video?.state === "encoding") return "Making the video from the frames";
  if (video?.state === "done") return video.file ? `Video saved to ${video.file}` : "Downloading the video";
  if (video?.state === "waiting") return `${progress.framesRendered} of ${progress.frameCount} frames rendered`;
  return `${progress.framesDownloaded} of ${progress.frameCount} frames in ${progress.outDir}`;
}

