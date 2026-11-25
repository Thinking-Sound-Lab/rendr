/** Shape of the JSON printed by blender/inspect_scene.py. Keep the two in sync. */

export type RenderEngine = "CYCLES" | "BLENDER_EEVEE" | "BLENDER_WORKBENCH" | (string & {});

export interface ExternalFile {
  kind: "image" | "font" | "sound" | "movie" | "library" | "volume" | "cache_file";
  name: string;
  path: string;
  exists: boolean;
  packed: boolean;
  /**
   * Blender can pack it into the .blend. Image sequences, movies and caches it can't: rendr uploads those
   * next to the scene instead (for an image sequence, its whole folder).
   */
  packable: boolean;
  /** The path as the .blend keeps it: "//" for relative, which for a linked datablock is relative to its library. */
  stored?: string;
  /** For a datablock linked from another .blend: that .blend, which holds the path. Null for the scene's own. */
  usedBy?: string | null;
  /** Images only: FILE, SEQUENCE, MOVIE or TILED (UDIM), whose `path` has a <UDIM> or <UVTILE> token. */
  source?: string;
  /** Libraries only: linked through another linked .blend, which holds the path Blender follows. */
  indirect?: boolean;
}

export interface Simulation {
  kind: "point_cache" | "fluid" | "geometry_nodes_bake";
  owner: string;
  /** null when Blender doesn't expose whether it's baked. */
  baked: boolean | null;
  /** Baked data lives in files next to the .blend rather than inside it. */
  onDisk: boolean;
  path: string | null;
  exists: boolean | null;
  /** The path as the .blend keeps it, when on disk. */
  stored?: string | null;
}

/** How the scene encodes its video, when it saves one. Values are Blender's names. */
export interface VideoOutput {
  /** e.g. "MPEG4", "MKV", "QUICKTIME". */
  container: string;
  /** e.g. "H264", "PRORES". */
  codec: string;
  /** "NONE" makes a silent video. */
  audioCodec: string;
}

export interface SceneReport {
  file: string;
  fileSizeBytes: number;
  /** Blender that ran the inspection. */
  blenderVersion: string;
  /** Major.minor of the Blender the .blend was last saved with, e.g. "5.2". */
  savedWithVersion: string;
  scene: string;
  engine: RenderEngine;
  frameStart: number;
  frameEnd: number;
  frameStep: number;
  fps: number;
  resolution: { x: number; y: number; percentage: number };
  samples: number | null;
  cyclesDevice: string | null;
  hasCamera: boolean;
  /** Blender's file format, e.g. "PNG", or "FFMPEG" for a video. */
  outputFormat: string;
  /** Set when the scene saves a video. */
  video: VideoOutput | null;
  usesSequencer: boolean;
  /** Sound strips in the sequencer, or speakers in the scene. */
  hasAudio: boolean;
  objectCount: number;
  externalFiles: ExternalFile[];
  simulations: Simulation[];
  /** Parts of the inspection that failed, so a partial report is still usable. */
  notes: string[];
}

export function frameCount(report: SceneReport): number {
  return Math.floor((report.frameEnd - report.frameStart) / report.frameStep) + 1;
}

export function outputSize(report: Pick<SceneReport, "resolution">): { x: number; y: number } {
  const scale = report.resolution.percentage / 100;
  return { x: Math.round(report.resolution.x * scale), y: Math.round(report.resolution.y * scale) };
}
