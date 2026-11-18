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
  outputFormat: string;
  usesSequencer: boolean;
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

export function outputSize(report: SceneReport): { x: number; y: number } {
  const scale = report.resolution.percentage / 100;
  return { x: Math.round(report.resolution.x * scale), y: Math.round(report.resolution.y * scale) };
}
