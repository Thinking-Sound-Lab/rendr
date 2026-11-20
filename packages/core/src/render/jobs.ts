import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";

import type { ScenePacker } from "../blender/pack.ts";
import { MACHINES, type MachineType } from "../cloud/catalog.ts";
import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import { ALARM_GRACE_MINUTES, type DefaultNetwork, type IdleAlarm, type ImageStore, type JobMachines, type JobStorage } from "../cloud/machine.ts";
import { launchInAnyZone } from "../cloud/zones.ts";
import type { SceneCheck } from "../scene/check-file.ts";
import type { VideoOutput } from "../scene/report.ts";
import { listUploadFiles, uploadRoots } from "../scene/uploads.ts";
import { estimateRender, GUESSED_SECONDS_PER_FRAME, type Estimate } from "./estimate.ts";
import { jobScript } from "./job-script.ts";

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
  estimate: Estimate;
  outDir: string;
  /** The scene saves a video: machines render PNG frames, and the last one to finish joins them into it. */
  video: VideoOutput | null;
  /** Files that go up beside the packed scene, relative to its folder. */
  uploads: string[];
  notes: string[];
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
}

export type ChunkState = "starting" | "rendering" | "done" | "failed";
export type VideoState = "waiting" | "encoding" | "done" | "failed";

export interface JobProgress {
  id: string;
  /** Every chunk has finished, well or not, and so has the video if the job makes one. */
  done: boolean;
  /** Done and everything worked: the video is downloaded, or, without one, every frame is. */
  ok: boolean;
  frameCount: number;
  /** Frames in storage so far. */
  framesRendered: number;
  /** Frames in outDir. A job that makes a video downloads just the video, unless the video fails. */
  framesDownloaded: number;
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
}

export interface RenderJobsOptions {
  machineType: MachineType;
  vcpuQuota: number;
  idleStopMinutes: number;
  pollMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 10_000;
/** A machine the cloud doesn't list yet may just be new. After this long, a missing machine has gone. */
const LISTING_GRACE_MS = 3 * 60_000;

/**
 * Renders a scene on GPU machines started from rendr's image: packs and uploads the scene, starts one
 * machine per chunk of frames, and downloads frames as they arrive. For a scene that saves a video, the
 * last machine to finish joins the frames into it, and only the video is downloaded. Machines delete
 * themselves when done.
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
    const frameCount = Math.floor((end - start) / step) + 1;

    const { machineType, vcpuQuota } = this.#options;
    const spec = MACHINES[machineType];
    const maxMachines = Math.floor(vcpuQuota / spec.vcpus);
    const notes: string[] = [];
    let machines = request.machines ?? estimateRender({ frames: frameCount, secondsPerFrame: GUESSED_SECONDS_PER_FRAME, machine: machineType, vcpuQuota }).machines;
    if (!Number.isInteger(machines) || machines < 1 || machines > maxMachines) {
      throw new CloudError("quota", `Your AWS quota allows 1 to ${maxMachines} ${machineType} machines at once, not ${machines}.`);
    }
    if (machines > 1 && report.simulations.some((sim) => sim.baked === false)) {
      machines = 1;
      notes.push("The scene has an unbaked simulation, so one machine renders every frame and the motion matches.");
    }
    machines = Math.min(machines, frameCount);

    const folder = dirname(file);
    return {
      file,
      scene: report.scene,
      engine: report.engine,
      frames: { start, end, step },
      frameCount,
      chunks: splitFrames(start, step, frameCount, machines),
      machineType,
      gpu: spec.gpu,
      usdPerHour: spec.onDemandUsdPerHour,
      estimate: estimateRender({ frames: frameCount, secondsPerFrame: GUESSED_SECONDS_PER_FRAME, machine: machineType, vcpuQuota, machines }),
      outDir: resolve(request.outDir ?? join(folder, "renders", basename(file, extname(file)))),
      video: report.video,
      uploads: listUploadFiles(folder, uploadRoots(report).inside),
      notes,
    };
  }

  /** Pack and upload the scene, then start the machines. Returns the job's id. */
  async start(plan: RenderPlan, onProgress: (message: string) => void = () => {}): Promise<string> {
    const { images, network, storage, machines, alarm, packer } = this.#deps;
    const { machineType, idleStopMinutes } = this.#options;
    const [image] = await images.list();
    if (image?.state !== "ready") throw new CloudError("not-set-up", "There's no GPU image yet. Create it with `rendr gpu setup`.");
    const placements = await network.placements(machineType);
    const networkId = placements[0]!.networkId;
    const firewallId = await network.findFirewall(networkId);
    if (!firewallId) throw new CloudError("not-set-up", "rendr's security group is missing. Run `rendr gpu remove`, then `rendr gpu setup` again.");
    const address = await storage.prepare(await network.storageRoute(networkId));

    const id = this.#newJobId();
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
    };
    // Saved after each machine starts, so if rendr itself is stopped part way, the job can still be followed or cancelled.
    const save = () => storage.write(`${folder}/job.json`, JSON.stringify(record, null, 2));
    await save();
    const started: string[] = [];
    try {
      for (const [index, chunk] of record.chunks.entries()) {
        const startupScript = jobScript({
          jobUrl: `${address}/${folder}`,
          chunk: index,
          chunks: record.chunks.length,
          start: chunk.start,
          end: chunk.end,
          frames: plan.frames,
          video,
        });
        const machineId = await launchInAnyZone(placements, machineType, (placement) =>
          machines.launch({ machineType, imageId: image.id, subnetId: placement.subnetId, firewallId, jobId: id, startupScript }),
        );
        chunk.machineId = machineId;
        await save();
        try {
          await alarm.ensure(machineId, idleStopMinutes + ALARM_GRACE_MINUTES, "remove");
        } catch (error) {
          // Never leave a machine running without its backstop.
          await machines.remove(machineId);
          throw error;
        }
        started.push(machineId);
        onProgress(`Started ${machineId} for frames ${chunk.start}–${chunk.end}`);
      }
    } catch (error) {
      // Without all its machines the job can't finish or make its video, so the ones running would only cost money.
      for (const machineId of started) {
        await machines.remove(machineId);
        await alarm.remove(machineId);
      }
      if (started.length) {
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
    const deadline = this.#clock.now() + (options.waitMs ?? 0);
    let reported = "";
    for (;;) {
      const progress = await this.#check(job, outDir);
      const line = progressLine(progress);
      if (line !== reported) {
        onProgress(line);
        reported = line;
      }
      if (progress.done) {
        // The machines delete themselves; their backstop alarms are rendr's to delete.
        for (const chunk of job.chunks) if (chunk.machineId) await this.#deps.alarm.remove(chunk.machineId);
        return progress;
      }
      if (this.#clock.now() >= deadline) return progress;
      await this.#clock.sleep(this.#pollMs);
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

  async #job(id: string): Promise<JobRecord> {
    if (!/^[a-z0-9-]+$/.test(id)) throw new CloudError("no-such-job", `"${id}" isn't a render job id.`);
    const text = await this.#deps.storage.read(`jobs/${id}/job.json`);
    if (!text) throw new CloudError("no-such-job", `There's no render job ${id}. Jobs are kept for 7 days.`);
    return JSON.parse(text) as JobRecord;
  }

  async #check(job: JobRecord, outDir: string): Promise<JobProgress> {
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
      const status = states[index]?.trim();
      const on = live.some((machine) => machine.id === chunk.machineId);
      let state: ChunkState;
      let failure: string | undefined;
      if (status === "done") state = "done";
      else if (status?.startsWith("failed")) [state, failure] = ["failed", failedReason(status)];
      else if (!chunk.machineId) [state, failure] = ["failed", "its machine never started"];
      else if (on || age < LISTING_GRACE_MS) state = status === "rendering" ? "rendering" : "starting";
      else [state, failure] = ["failed", "its machine switched off before it finished"];
      return { ...chunk, state, failure };
    });
    const chunksDone = chunks.every((chunk) => chunk.state === "done" || chunk.state === "failed");
    const chunksOk = chunks.every((chunk) => chunk.state === "done");

    let video: JobProgress["video"];
    if (job.video) {
      const status = videoStatus?.trim();
      if (!chunksDone) video = { state: "waiting" };
      else if (!chunksOk) video = { state: "failed", failure: "not every frame rendered" };
      else if (status === "done") {
        const file = await this.#downloadVideo(folder, outDir);
        video = file ? { state: "done", file } : { state: "failed", failure: "the video is missing from storage" };
      } else if (status?.startsWith("failed")) video = { state: "failed", failure: failedReason(status) };
      else if (live.length) video = { state: status === "encoding" ? "encoding" : "waiting" };
      else video = { state: "failed", failure: "its machine switched off before the video was made" };
    }

    // Without the video, the frames are what the user gets.
    const downloadFrames = !job.video || video?.state === "failed";
    if (downloadFrames) {
      for (const frame of frames) {
        const target = join(outDir, basename(frame.key));
        if (!existsSync(target) || statSync(target).size !== frame.size) await storage.download(frame.key, target);
      }
    }

    const done = chunksDone && (!video || video.state === "done" || video.state === "failed");
    return {
      id: job.id,
      done,
      ok: done && chunksOk && (video ? video.state === "done" : frames.length >= job.frameCount),
      frameCount: job.frameCount,
      framesRendered: frames.length,
      framesDownloaded: downloadFrames ? frames.length : 0,
      chunks,
      video,
      machinesOn: live.length,
      outDir,
    };
  }

  /** Downloads the job's video into outDir. Returns its path, or undefined if storage has none. */
  async #downloadVideo(folder: string, outDir: string): Promise<string | undefined> {
    const [file] = await this.#deps.storage.list(`${folder}/video/`);
    if (!file) return undefined;
    const target = join(outDir, basename(file.key));
    if (!existsSync(target) || statSync(target).size !== file.size) await this.#deps.storage.download(file.key, target);
    return target;
  }

  /** Sortable and readable: 20261118-201530-a1b2. */
  #newJobId(): string {
    const stamp = new Date(this.#clock.now()).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    return `${stamp}-${randomBytes(2).toString("hex")}`;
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

/** "failed <reason>" → the reason. */
function failedReason(status: string): string {
  return status.slice("failed".length).trim() || "unknown error";
}

/** One line about where the job is, for progress messages. */
function progressLine(progress: JobProgress): string {
  const { video } = progress;
  if (video?.state === "encoding") return "Making the video from the frames";
  if (video?.state === "done") return `Video saved to ${video.file}`;
  if (video?.state === "waiting") return `${progress.framesRendered} of ${progress.frameCount} frames rendered`;
  return `${progress.framesDownloaded} of ${progress.frameCount} frames in ${progress.outDir}`;
}

function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
