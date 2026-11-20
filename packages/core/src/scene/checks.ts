import type { RendrConfig } from "../config.ts";
import { frameCount, outputSize, type SceneReport } from "./report.ts";
import { uploadRoots } from "./uploads.ts";

export type Severity = "error" | "warning" | "info";

export interface Issue {
  severity: Severity;
  code: string;
  message: string;
}

/** Compare dotted versions numerically: negative if a < b, 0 if equal, positive if a > b. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function minorVersion(version: string): string {
  return version.split(".").slice(0, 2).join(".");
}

/** Problems that would make a cloud render fail, look wrong, or cost more than it should. */
export function checkScene(report: SceneReport, config: Pick<RendrConfig, "cloudBlenderVersion">): Issue[] {
  const issues: Issue[] = [];
  const add = (severity: Severity, code: string, message: string) => issues.push({ severity, code, message });

  if (!report.hasCamera) add("error", "no-camera", "The scene has no active camera, so there's nothing to render.");
  if (frameCount(report) < 1) add("error", "no-frames", `Frame range ${report.frameStart}–${report.frameEnd} is empty.`);

  const cloud = config.cloudBlenderVersion;
  const saved = minorVersion(report.savedWithVersion);
  if (compareVersions(saved, minorVersion(cloud)) > 0) {
    add("error", "blender-newer", `Saved with Blender ${saved}, newer than the cloud's ${cloud}.`);
  } else if (saved !== minorVersion(cloud)) {
    add("warning", "blender-older", `Saved with Blender ${saved}; the cloud renders with ${cloud}, so results can differ slightly.`);
  }

  for (const file of report.externalFiles) {
    if (!file.packed && !file.exists) add("error", "missing-file", `Missing ${file.kind} "${file.name}": ${file.path}`);
  }
  const toPack = report.externalFiles.filter((file) => !file.packed && file.packable && file.exists).length;
  if (toPack > 0) add("info", "will-pack", `${toPack} external file${toPack === 1 ? "" : "s"} will be packed into the upload.`);
  const uploads = uploadRoots(report);
  for (const path of uploads.outside) {
    add("error", "outside-folder", `Blender can't pack ${path}, and rendr only uploads such files from the scene's own folder. Move it into the folder the .blend is in.`);
  }
  const unpackable = report.externalFiles.filter((file) => !file.packed && !file.packable && file.exists).length;
  if (unpackable > 0) {
    add("info", "will-upload", `${unpackable} file${unpackable === 1 ? "" : "s"} Blender can't pack (image sequences, movie clips, caches) will be uploaded next to the scene.`);
  }

  for (const sim of report.simulations) {
    if (sim.baked === false) {
      add("warning", "sim-not-baked", `Simulation "${sim.owner}" isn't baked. Split across machines, each chunk would simulate on its own and the motion wouldn't match. Bake it first.`);
    } else if (sim.onDisk && sim.exists === false) {
      add("error", "sim-cache-missing", `Simulation cache for "${sim.owner}" is missing: ${sim.path}`);
    } else if (sim.onDisk && sim.path && !uploads.outside.includes(sim.path)) {
      add("info", "sim-cache-upload", `Simulation cache for "${sim.owner}" will be uploaded from ${sim.path}`);
    }
  }

  if (report.hasAudio && !report.video) {
    add("info", "audio-not-saved", "The scene has sound, but it saves image frames, which can't carry it. For one video with the sound, set Output › Media Type to Video and pick an audio codec.");
  } else if (report.hasAudio && report.video?.audioCodec === "NONE") {
    add("warning", "video-silent", "The scene has sound, but its video's audio codec is No Audio, so the video will be silent. Pick one (AAC suits MP4) in Output › Encoding › Audio.");
  }
  if (report.resolution.percentage !== 100) {
    const size = outputSize(report);
    add("info", "resolution-scaled", `Renders at ${report.resolution.percentage}% (${size.x}×${size.y}).`);
  }
  for (const note of report.notes) add("warning", "inspect-note", note);

  return issues;
}
