import { join } from "node:path";

let bundledCoreDir: string | undefined;

/**
 * For a program that bundles core, where its non-TypeScript files are: after bundling, this module no longer
 * sits inside the package. The desktop app sets it at startup. It stays in this process rather than in an
 * environment variable, because everything the app starts inherits its environment: agents, their shells, and
 * the `rendr` command they run, which may be another checkout or install of rendr with files of its own.
 */
export function setCoreDir(dir: string): void {
  bundledCoreDir = dir;
}

/**
 * The package folder holding core's non-TypeScript files: `blender/` (scripts that run inside Blender)
 * and `cloud/` (scripts that run on the GPU machines).
 */
export function coreDir(): string {
  return bundledCoreDir ?? join(import.meta.dirname, "..");
}
