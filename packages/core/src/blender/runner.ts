import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

import { coreDir } from "../paths.ts";

const execFileAsync = promisify(execFile);

const MAC_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender";
const JSON_BEGIN = "@@RENDR_JSON_BEGIN@@";
const JSON_END = "@@RENDR_JSON_END@@";

/** Folder of Python scripts that run inside Blender. */
export function blenderScriptsDir(): string {
  return join(coreDir(), "blender");
}

export function findBlender(): string {
  if (process.env.RENDR_BLENDER) return process.env.RENDR_BLENDER;
  if (existsSync(MAC_BLENDER)) return MAC_BLENDER;
  return "blender";
}

export interface BlenderScriptOptions {
  script: string;
  blendFile?: string;
  /** Passed to the script after "--". */
  args?: string[];
  timeoutMs?: number;
}

/**
 * Run a Python script in background Blender without user add-ons or scripts embedded in the
 * file, and return the JSON it prints between the marker lines (undefined if it prints none).
 */
export async function runBlenderScript(options: BlenderScriptOptions): Promise<unknown> {
  const args = ["-b", "--factory-startup", "-noaudio", "--disable-autoexec"];
  if (options.blendFile) args.push(options.blendFile);
  args.push("--python", options.script, "--python-exit-code", "3");
  if (options.args?.length) args.push("--", ...options.args);

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(findBlender(), args, {
      timeout: options.timeoutMs ?? 120_000,
      maxBuffer: 64 * 1024 * 1024,
    }));
  } catch (error) {
    const output = error as { stdout?: string; stderr?: string; message: string };
    const tail = `${output.stdout ?? ""}${output.stderr ?? ""}`.trim().split("\n").slice(-15).join("\n");
    throw new Error(`Blender failed running ${options.script}: ${output.message}\n${tail}`);
  }

  const start = stdout.indexOf(JSON_BEGIN);
  const end = stdout.indexOf(JSON_END, start);
  if (start === -1 || end === -1) return undefined;
  return JSON.parse(stdout.slice(start + JSON_BEGIN.length, end));
}
