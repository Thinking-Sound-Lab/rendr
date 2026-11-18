import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { blenderScriptsDir, runBlenderScript } from "../blender/runner.ts";
import type { SceneReport } from "./report.ts";

export async function inspectScene(blendFile: string): Promise<SceneReport> {
  const path = resolve(blendFile);
  if (!existsSync(path)) throw new Error(`No such file: ${path}`);
  if (!path.endsWith(".blend")) throw new Error(`Not a .blend file: ${path}`);

  const report = await runBlenderScript({
    script: join(blenderScriptsDir(), "inspect_scene.py"),
    blendFile: path,
  });
  if (!report) throw new Error(`Blender opened ${path} but returned no scene report`);
  return report as SceneReport;
}
