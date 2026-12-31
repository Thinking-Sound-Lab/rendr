import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { build } from "esbuild";

import { TARGETS } from "./targets.ts";

/*
 * Packs the rendr command into one archive per system that runs without Node, pnpm or this repo:
 *
 *   dist/rendr-<version>-<platform>-<arch>.tar.gz
 *     bin/rendr        runs lib/rendr.mjs with the Node beside it
 *     runtime/node     Node from nodejs.org, checked against its published checksums
 *     lib/rendr.mjs    the CLI and its dependencies in one file
 *     blender/, cloud/ files rendr hands to Blender and to new GPU machines (core's own layout, so
 *                      core finds them next to lib/ as it does in the repo)
 *     lib/rendr-mcp.mjs  the stdio MCP server
 *     skill/, skills/  the general, GPU, animation, stickman and video editing skills
 *     install          installs it for the current user; see scripts/install.sh
 *   dist/SHA256SUMS.txt
 *
 *   dist/latest      the version, and dist/api-url the website it signs in to, for scripts/release.ts
 *
 * Usage: RENDR_API_URL=<rendr's website> RENDR_GPU_URL=<rendr's GPU server> pnpm cli:build [--all | <platform>-<arch> ...]
 * (default: this computer's system). The command signs in to RENDR_API_URL and does its GPU work through RENDR_GPU_URL;
 * without them, through the site and GPU server on the computer it runs on (pnpm site, pnpm server).
 */

/** Files in packages/core that the CLI reads at run time. */
const RUNTIME_FILES = [
  "blender/inspect_scene.py",
  "blender/pack_scene.py",
  "blender/relink_scene.py",
  "cloud/bootstrap.sh",
  "cloud/render-job.sh",
  "cloud/render-blender.py",
  "cloud/project-job.sh",
  "cloud/project-machine.py",
  "cloud/gpu-task.sh",
  "cloud/storage-proxy.py",
];

const cli = join(import.meta.dirname, "..");
const core = join(cli, "..", "core");
const dist = join(cli, "..", "..", "dist");
const cache = join(dist, ".cache");
// A release's version comes from the workflow (RENDR_RELEASE_VERSION, scripts/next-version.ts); otherwise package.json's.
const version: string = process.env.RENDR_RELEASE_VERSION || JSON.parse(readFileSync(join(cli, "package.json"), "utf8")).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`The rendr command's version must be like 1.2.3, not ${JSON.stringify(version)}.`);
// The Node that builds and tests the bundle is the one that ships with it.
const nodeVersion = process.versions.node;

const args = process.argv.slice(2);
const targets = args.includes("--all") ? TARGETS : args.length ? args : [`${process.platform}-${process.arch}`];
for (const target of targets) if (!TARGETS.includes(target)) throw new Error(`Unknown system "${target}". Choose from ${TARGETS.join(", ")}.`);

const apiUrl = process.env.RENDR_API_URL;
if (!apiUrl) console.warn("RENDR_API_URL isn't set, so this build signs in to http://localhost:3000. Set it to rendr's website for a release.");
const gpuUrl = process.env.RENDR_GPU_URL;
if (!gpuUrl) console.warn("RENDR_GPU_URL isn't set, so this build's GPU work goes to http://localhost:8080. Set it to rendr's GPU server for a release.");

mkdirSync(cache, { recursive: true });
const bundles = join(cache, version);
await build({
  entryPoints: { rendr: join(cli, "src", "main.ts"), "rendr-mcp": join(cli, "..", "mcp", "src", "main.ts") },
  outdir: bundles,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Some dependencies are CommonJS and call require() for Node's built-in modules.
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  define: {
    "process.env.RENDR_VERSION": JSON.stringify(version),
    ...(apiUrl ? { "process.env.RENDR_DEFAULT_API_URL": JSON.stringify(apiUrl) } : {}),
    ...(gpuUrl ? { "process.env.RENDR_DEFAULT_GPU_URL": JSON.stringify(gpuUrl) } : {}),
  },
  logLevel: "warning",
});

const sums: string[] = [];
for (const target of targets) {
  const name = `rendr-${version}-${target}`;
  const root = join(dist, name);
  rmSync(root, { recursive: true, force: true });
  for (const folder of ["bin", "runtime", "lib", "blender", "cloud", "skill"]) mkdirSync(join(root, folder), { recursive: true });

  for (const file of ["rendr.mjs", "rendr-mcp.mjs"]) copyFileSync(join(bundles, file), join(root, "lib", file));
  for (const script of RUNTIME_FILES) copyFileSync(join(core, script), join(root, script));
  for (const folder of ["skill", "skills"]) cpSync(join(cli, folder), join(root, folder), { recursive: true, filter: source => !/__pycache__|stickman[\\/]example[\\/]build/.test(source) });
  copyFileSync(join(cli, "scripts", "install.sh"), join(root, "install"));
  writeFileSync(join(root, "VERSION"), `${version}\n`);
  writeFileSync(
    join(root, "bin", "rendr"),
    '#!/bin/sh\n# Runs rendr with the Node that ships with it.\ndir=$(cd "$(dirname "$0")/.." && pwd) || exit 1\nexec "$dir/runtime/node" "$dir/lib/rendr.mjs" "$@"\n',
  );
  copyFileSync(await nodeBinary(target), join(root, "runtime", "node"));
  for (const file of ["install", "bin/rendr", "runtime/node"]) chmodSync(join(root, file), 0o755);

  const archive = `${name}.tar.gz`;
  execFileSync("tar", ["-czf", archive, name], { cwd: dist });
  rmSync(root, { recursive: true });
  sums.push(`${sha256(join(dist, archive))}  ${archive}`);
  console.log(`Built dist/${archive}`);
}
writeFileSync(join(dist, "SHA256SUMS.txt"), `${sums.join("\n")}\n`);
writeFileSync(join(dist, "latest"), `${version}\n`);
writeFileSync(join(dist, "api-url"), `${apiUrl ?? "http://localhost:3000"}\n`);

/** Node's executable for `target`, downloaded once into the cache and checked against nodejs.org's checksums. */
async function nodeBinary(target: string): Promise<string> {
  const folder = `node-v${nodeVersion}-${target}`;
  const binary = join(cache, `${folder}.bin`);
  if (existsSync(binary)) return binary;

  const base = `https://nodejs.org/dist/v${nodeVersion}`;
  const tarball = join(cache, `${folder}.tar.gz`);
  const shasums = await download(`${base}/SHASUMS256.txt`);
  const expected = shasums.toString("utf8").match(new RegExp(`^([0-9a-f]{64})  ${folder}\\.tar\\.gz$`, "m"))?.[1];
  if (!expected) throw new Error(`nodejs.org lists no ${folder}.tar.gz`);
  writeFileSync(tarball, await download(`${base}/${folder}.tar.gz`));
  if (sha256(tarball) !== expected) throw new Error(`${folder}.tar.gz didn't match its checksum`);

  execFileSync("tar", ["-xzf", tarball, "-C", cache, `${folder}/bin/node`]);
  copyFileSync(join(cache, folder, "bin", "node"), binary);
  rmSync(join(cache, folder), { recursive: true });
  rmSync(tarball);
  return binary;
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Couldn't download ${url}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
