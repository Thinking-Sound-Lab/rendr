import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { build } from "esbuild";

/*
 * Packs the rendr command into one archive per system that runs without Node, pnpm or this repo:
 *
 *   dist/rendr-<version>-<platform>-<arch>.tar.gz
 *     bin/rendr        runs lib/rendr.mjs with the Node beside it
 *     runtime/node     Node from nodejs.org, checked against its published checksums
 *     lib/rendr.mjs    the CLI and its dependencies in one file
 *     blender/, cloud/ files rendr hands to Blender and to new GPU machines (core's own layout, so
 *                      core finds them next to lib/ as it does in the repo)
 *     skill/SKILL.md   the agent skill
 *     install          installs it for the current user; see scripts/install.sh
 *   dist/SHA256SUMS.txt
 *
 * Usage: pnpm cli:build [--all | <platform>-<arch> ...]   (default: this computer's system)
 */

const TARGETS = ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"];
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
];

const cli = join(import.meta.dirname, "..");
const core = join(cli, "..", "core");
const dist = join(cli, "..", "..", "dist");
const cache = join(dist, ".cache");
const version: string = JSON.parse(readFileSync(join(cli, "package.json"), "utf8")).version;
// The Node that builds and tests the bundle is the one that ships with it.
const nodeVersion = process.versions.node;

const args = process.argv.slice(2);
const targets = args.includes("--all") ? TARGETS : args.length ? args : [`${process.platform}-${process.arch}`];
for (const target of targets) if (!TARGETS.includes(target)) throw new Error(`Unknown system "${target}". Choose from ${TARGETS.join(", ")}.`);

mkdirSync(cache, { recursive: true });
const bundle = join(cache, `rendr-${version}.mjs`);
await build({
  entryPoints: [join(cli, "src", "main.ts")],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Some dependencies are CommonJS and call require() for Node's built-in modules.
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  define: { "process.env.RENDR_VERSION": JSON.stringify(version) },
  logLevel: "warning",
});

const sums: string[] = [];
for (const target of targets) {
  const name = `rendr-${version}-${target}`;
  const root = join(dist, name);
  rmSync(root, { recursive: true, force: true });
  for (const folder of ["bin", "runtime", "lib", "blender", "cloud", "skill"]) mkdirSync(join(root, folder), { recursive: true });

  copyFileSync(bundle, join(root, "lib", "rendr.mjs"));
  for (const script of RUNTIME_FILES) copyFileSync(join(core, script), join(root, script));
  cpSync(join(cli, "skill"), join(root, "skill"), { recursive: true });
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
