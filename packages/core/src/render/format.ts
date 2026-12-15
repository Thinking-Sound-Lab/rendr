import { GPU_CREDITS } from "../account/subscriptions.ts";
import type { VideoOutput } from "../scene/report.ts";
import { TEST_FRAMES, type Estimate, type FrameTimes } from "./estimate.ts";
import type { JobProgress, RenderPlan } from "./jobs.ts";

/* Plain-text summaries of render jobs, shared by the CLI and the MCP tools. */

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function minutes(value: number): number {
  return Math.ceil(value);
}

/**
 * Cost and time, and where the frame times come from: "about $4.60 and 25 min: frames take 8.5 s, as render
 * … measured on 2026-11-22", or a range for a guess. `guess` names what the guess is for, e.g. "Cycles at 1920×1080".
 */
export function formatEstimate(low: Estimate, high: Estimate, times: FrameTimes, guess: string): string {
  if (times.measured) {
    return `about ${usd(high.costUsd)} and ${minutes(high.wallMinutes)} min: frames take ${times.high} s, as render ${times.measured.jobId} measured on ${times.measured.at.slice(0, 10)}`;
  }
  const time = minutes(low.wallMinutes) === minutes(high.wallMinutes) ? `${minutes(high.wallMinutes)}` : `${minutes(low.wallMinutes)}–${minutes(high.wallMinutes)}`;
  return `${usd(low.costUsd)}–${usd(high.costUsd)} and ${time} min if frames take ${times.low}–${times.high} s, a guess for ${guess}: nothing has timed this scene yet`;
}

/** "MPEG4 (H264, AAC sound)", in Blender's names. */
function videoFormat(video: VideoOutput): string {
  return `${video.container} (${video.codec}, ${video.audioCodec === "NONE" ? "no sound" : `${video.audioCodec} sound`})`;
}

export function formatRenderPlan(plan: RenderPlan): string {
  const { frames, estimate, estimateLow, times } = plan;
  const every = frames.step === 1 ? "" : `, one in every ${frames.step}`;
  const guess = `${ENGINE_NAMES[plan.engine] ?? plan.engine} on ${plan.gpu}`;
  const cost = formatEstimate(estimateLow, estimate, times, guess);
  const lines = [
    `rendr will render "${plan.scene}" from ${plan.file}:`,
    `  Frames    ${frames.start}–${frames.end}${every}: ${plural(plan.frameCount, "frame")}, ${plan.engine}`,
    `  Machines  ${plural(plan.chunks.length, "machine")}: ${plan.machineType} (${plan.gpu}), ${usd(plan.usdPerHour)}/h each`,
    ...plan.chunks.map((chunk, index) => `            ${index + 1}. frames ${chunk.start}–${chunk.end} (${chunk.frames})`),
    `  Uploads   the scene, packed${plan.uploads.length ? `, and ${plural(plan.uploads.length, "file")} Blender can't pack` : ""}`,
    ...(plan.video ? [`  Video     ${videoFormat(plan.video)}, joined from PNG frames by the last machine to finish`] : []),
    `  Saves to  ${plan.outDir}${plan.video ? " (just the video)" : ""}`,
    "",
    `Monthly plan estimate: ${(estimateLow.gpuHours * GPU_CREDITS[plan.machineType]).toFixed(2)}–${(estimate.gpuHours * GPU_CREDITS[plan.machineType]).toFixed(2)} credits across all machines.`,
    `Cost ${cost}.${plan.video ? " Making the video adds a few minutes." : ""}`,
    ...(plan.testCostUsd === null
      ? []
      : [`To know first, time ${TEST_FRAMES} of its frames on one machine (about ${usd(plan.testCostUsd)}): rendr render "${plan.file}" --test --yes`]),
    ...(plan.chunks.length > 1 ? ["If AWS has fewer of these machines free than planned, the ones it has share the frames: slower, about the same cost."] : []),
    "Machines delete themselves when their frames are done. Job files are kept in your S3 bucket for 7 days.",
    "The first render also creates that private bucket and a free S3 endpoint in your default VPC, so machines reach it without credentials.",
    ...plan.notes,
  ];
  return lines.join("\n");
}

const ENGINE_NAMES: Record<string, string> = { CYCLES: "Cycles", BLENDER_EEVEE: "EEVEE", BLENDER_EEVEE_NEXT: "EEVEE", BLENDER_WORKBENCH: "Workbench" };

const VIDEO_STATES = {
  waiting: "made once every frame has rendered",
  encoding: "being made from the frames",
  done: "saved to",
  failed: "failed:",
};

export function formatJobProgress(progress: JobProgress): string {
  const { video } = progress;
  const lines = [
    video && video.state !== "failed"
      ? `Job ${progress.id}: ${progress.framesRendered} of ${plural(progress.frameCount, "frame")} rendered`
      : `Job ${progress.id}: ${progress.framesDownloaded} of ${plural(progress.frameCount, "frame")} downloaded to ${progress.outDir}`,
  ];
  for (const [index, chunk] of progress.chunks.entries()) {
    const failure = chunk.failure ? `: ${chunk.failure}` : "";
    lines.push(`  ${index + 1}. frames ${chunk.start}–${chunk.end}  ${chunk.state}${failure}`);
  }
  if (video) {
    const state = video.state === "done" && !video.file ? "made, downloading" : [VIDEO_STATES[video.state], video.file ?? video.failure].filter(Boolean).join(" ");
    lines.push(`  Video  ${state}`);
  }
  if (progress.downloadsPending) lines.push("More is ready to download than this call had time for.");
  if (!progress.done) {
    lines.push(`${plural(progress.machinesOn, "machine")} on. Check again with \`rendr job ${progress.id}\`, or follow it with \`rendr job ${progress.id} --wait\`.`);
  } else if (progress.ok) {
    lines.push(video ? `Done: ${video.file}. Every machine has switched itself off.` : "Done. Every machine has switched itself off.");
    if (progress.test) lines.push(`The test has timed the scene: \`rendr render "${progress.file}"\` now estimates with what it measured.`);
  } else {
    const logs = video ? "the job's chunks/ folder and video.log" : "the job's chunks/ folder";
    lines.push(`Finished with problems. Frames that did render are in ${progress.outDir}; logs are in ${logs} in S3.`);
  }
  return lines.join("\n");
}
