import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { inspectScene } from "../scene/inspect.ts";
import type { SceneReport } from "../scene/report.ts";
import { blenderScriptsDir, runBlenderScript } from "./runner.ts";

/** Reads a .blend on this computer for a cloud project: what it uses, and a copy of it with some paths changed. */
export interface SceneReader {
  inspect(blendFile: string): Promise<SceneReport>;
  /**
   * Saves a copy of the scene at `outFile` in which the scene's own datablocks (and the .blend files it links
   * directly) at each absolute path in `paths` use the "//" path it maps to, relative to the original's folder.
   */
  relink(blendFile: string, outFile: string, paths: Record<string, string>): Promise<void>;
}

/** A big scene takes a while to load and save. */
const RELINK_TIMEOUT_MS = 15 * 60_000;

/** With the Blender on this computer, headless, with no add-ons and none of the scene's own scripts. */
export class LocalBlenderScenes implements SceneReader {
  inspect(blendFile: string): Promise<SceneReport> {
    return inspectScene(blendFile);
  }

  async relink(blendFile: string, outFile: string, paths: Record<string, string>): Promise<void> {
    const work = mkdtempSync(join(tmpdir(), "rendr-relink-"));
    try {
      const listed = join(work, "paths.json");
      writeFileSync(listed, JSON.stringify(paths));
      await runBlenderScript({
        script: join(blenderScriptsDir(), "relink_scene.py"),
        blendFile: resolve(blendFile),
        args: [resolve(outFile), listed],
        timeoutMs: RELINK_TIMEOUT_MS,
      });
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    // Blender can fail to save without raising an error, e.g. when the folder doesn't exist.
    if (!existsSync(outFile)) throw new Error(`Blender didn't save the copy of ${blendFile}`);
  }
}
