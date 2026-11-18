import { join } from "node:path";

/**
 * The package folder holding core's non-TypeScript files: `blender/` (scripts that run inside Blender)
 * and `cloud/` (scripts that run on the GPU machines). Bundled apps set RENDR_CORE_DIR, because after
 * bundling this module no longer sits inside the package.
 */
export function coreDir(): string {
  return process.env.RENDR_CORE_DIR ?? join(import.meta.dirname, "..");
}
