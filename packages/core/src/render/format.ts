import type { VideoOutput } from "../scene/report.ts";
import type { JobProgress, RenderPlan } from "./jobs.ts";

/* Plain-text summaries of render jobs, shared by the CLI and the MCP tools. */

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "MPEG4 (H264, AAC sound)", in Blender's names. */
function videoFormat(video: VideoOutput): string {
  return `${video.container} (${video.codec}, ${video.audioCodec === "NONE" ? "no sound" : `${video.audioCodec} sound`})`;
}

export function formatRenderPlan(plan: RenderPlan): string {
  const { frames, estimate } = plan;
  const every = frames.step === 1 ? "" : `, one in every ${frames.step}`;
  const lines = [
    `rendr will render "${plan.scene}" from ${plan.file}:`,
    `  Frames    ${frames.start}–${frames.end}${every}: ${plural(plan.frameCount, "frame")}, ${plan.engine}`,
    `  Machines  ${plural(plan.chunks.length, "machine")}: ${plan.machineType} (${plan.gpu}), ${usd(plan.usdPerHour)}/h each`,
    ...plan.chunks.map((chunk, index) => `            ${index + 1}. frames ${chunk.start}–${chunk.end} (${chunk.frames})`),
    `  Uploads   the scene, packed${plan.uploads.length ? `, and ${plural(plan.uploads.length, "file")} Blender can't pack` : ""}`,
    ...(plan.video ? [`  Video     ${videoFormat(plan.video)}, joined from PNG frames by the last machine to finish`] : []),
    `  Saves to  ${plan.outDir}${plan.video ? " (just the video)" : ""}`,
    "",
    `Rough cost ${usd(estimate.costUsd)}, about ${Math.ceil(estimate.wallMinutes)} min (guessing 1 s per frame until real renders are timed)${plan.video ? ", plus a few minutes to make the video" : ""}.`,
    "Machines delete themselves when their frames are done. Job files are kept in your S3 bucket for 7 days.",
    "The first render also creates that private bucket and a free S3 endpoint in your default VPC, so machines reach it without credentials.",
    ...plan.notes,
  ];
  return lines.join("\n");
}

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
  if (video) lines.push(`  Video  ${[VIDEO_STATES[video.state], video.file ?? video.failure].filter(Boolean).join(" ")}`);
  if (!progress.done) {
    lines.push(`${plural(progress.machinesOn, "machine")} on. Check again with \`rendr job ${progress.id}\`, or follow it with \`rendr job ${progress.id} --wait\`.`);
  } else if (progress.ok) {
    lines.push(video ? `Done: ${video.file}. Every machine has switched itself off.` : "Done. Every machine has switched itself off.");
  } else {
    const logs = video ? "the job's chunks/ folder and video.log" : "the job's chunks/ folder";
    lines.push(`Finished with problems. Frames that did render are in ${progress.outDir}; logs are in ${logs} in S3.`);
  }
  return lines.join("\n");
}
