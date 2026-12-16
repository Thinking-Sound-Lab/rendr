import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { build } from "esbuild";

/*
 * Bundles the GPU server into one file, dist/server.mjs, with every dependency inside: Node won't run TypeScript from
 * node_modules (where a deployed @rendr/core would live), and the container (Dockerfile) then needs nothing installed.
 * `pnpm server:build`, before packages/infra deploys it.
 */

const root = join(import.meta.dirname, "..");
const dist = join(root, "dist", "server.mjs");
rmSync(dist, { force: true });
// Only the project programs and published skills are needed by hosted MCP.
const runtime = join(root, "dist", "runtime");
rmSync(runtime, { recursive: true, force: true });
mkdirSync(join(runtime, "cloud"), { recursive: true });
for (const file of ["project-job.sh", "project-machine.py", "render-blender.py"]) {
  cpSync(join(root, "..", "core", "cloud", file), join(runtime, "cloud", file));
}
for (const name of ["rendr-animation", "rendr-gpu"]) {
  cpSync(join(root, "..", "cli", "skills", name), join(runtime, "skills", name), {
    recursive: true, filter: source => !source.includes("__pycache__"),
  });
}
await build({
  entryPoints: [join(root, "src", "main.ts")],
  outfile: dist,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  sourcemap: true,
  // Some dependencies still call require(); give the bundle one.
  banner: { js: "import { createRequire as __rendrRequire } from 'node:module'; const require = __rendrRequire(import.meta.url);" },
  logLevel: "info",
});
