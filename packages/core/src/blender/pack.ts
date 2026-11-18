import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { blenderScriptsDir, runBlenderScript } from "./runner.ts";

/** Saves a copy of a scene with everything Blender can pack packed into it. */
export interface ScenePacker {
  /** Returns notes about anything that couldn't be packed. */
  pack(blendFile: string, outFile: string): Promise<string[]>;
}

/** Packing large scenes can take a while: textures are read and compressed into the copy. */
const PACK_TIMEOUT_MS = 15 * 60_000;

/** Packs with the Blender on this computer, using blender/pack_scene.py. */
export class LocalBlenderPacker implements ScenePacker {
  async pack(blendFile: string, outFile: string): Promise<string[]> {
    const result = (await runBlenderScript({
      script: join(blenderScriptsDir(), "pack_scene.py"),
      blendFile: resolve(blendFile),
      args: [resolve(outFile)],
      timeoutMs: PACK_TIMEOUT_MS,
    })) as { notes?: string[] } | undefined;
    // Blender can fail to save without raising an error, e.g. when the folder doesn't exist.
    if (!existsSync(outFile)) throw new Error(`Blender didn't save the packed copy of ${blendFile}`);
    return result?.notes ?? [];
  }
}
