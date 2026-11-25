import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { createDownloads, loadConfig, type CliRelease } from "@rendr/core";

/*
 * Publishes the rendr command that scripts/build.ts left in dist/ to rendr's downloads bucket in S3, where the
 * website's installer (`curl <site>/install | sh`) gets it:
 *
 *   rendr-downloads-<account>-<region>/cli/latest               the version installers get
 *   rendr-downloads-<account>-<region>/cli/<version>/...        that version's archives and SHA256SUMS.txt
 *
 * Usage:
 *   RENDR_API_URL=https://<rendr's website> pnpm cli:build --all
 *   pnpm cli:release          reads only: what it would create and upload
 *   pnpm cli:release --yes    creates the bucket if needed (anyone can read cli/*), uploads, then moves `latest`
 *
 * It uses rendr's AWS settings (~/.rendr/config.json: awsProfile, region).
 */

const TARGETS = ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"];
const dist = join(import.meta.dirname, "..", "..", "..", "dist");

const { values } = parseArgs({ options: { yes: { type: "boolean", short: "y", default: false } } });

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function read(name: string): string {
  const file = join(dist, name);
  if (!existsSync(file)) fail(`dist/${name} is missing. Build first: RENDR_API_URL=https://<rendr's website> pnpm cli:build --all`);
  return readFileSync(file, "utf8");
}

const version = read("latest").trim();
const apiUrl = read("api-url").trim();
const { hostname } = new URL(apiUrl);
if (hostname === "localhost" || hostname === "127.0.0.1" || !apiUrl.startsWith("https://")) {
  fail(`This build signs in to ${apiUrl}, not rendr's website. Build again with RENDR_API_URL=https://<rendr's website>.`);
}
const archives = read("SHA256SUMS.txt")
  .split("\n")
  .map((line) => line.trim().split(/\s+/)[1])
  .filter((name): name is string => Boolean(name));
for (const archive of archives) if (!existsSync(join(dist, archive))) fail(`dist/${archive} is listed in SHA256SUMS.txt but missing. Build again.`);
const missing = TARGETS.filter((target) => !archives.includes(`rendr-${version}-${target}.tar.gz`));

const release: CliRelease = { version, dir: dist, archives };
const downloads = createDownloads(loadConfig());
const plan = await downloads.plan(release);

const lines = [
  `rendr ${version}, signing in to ${apiUrl}`,
  `Bucket: ${plan.bucket}${plan.createBucket ? " (new: anyone may read cli/*, nothing else)" : ""}`,
  `Installers get: ${plan.current ?? "nothing yet"} → ${version}`,
  plan.alreadyPublished ? `${version} is published already: only cli/latest changes.` : "Uploads:",
  ...plan.uploads.map((upload) => `  ${upload.key}  ${(upload.bytes / 1024 / 1024).toFixed(1)} MB`),
];
if (missing.length) lines.push(`Not built for ${missing.join(", ")}: installs there will fail. Build with --all to include them.`);
process.stdout.write(`${lines.join("\n")}\n\n`);

if (!values.yes) {
  process.stdout.write(`Nothing was created or uploaded. Run again with --yes to publish.\nThe website's RENDR_DOWNLOAD_URL will be ${plan.url}\n`);
  process.exit(0);
}

await downloads.publish(release, (message) => process.stderr.write(`${message}\n`));

// Read it back as an installer would, without AWS credentials.
let check: string;
try {
  const response = await fetch(`${plan.url}/latest`, { cache: "no-store" });
  const text = (await response.text()).trim();
  check = response.ok && text === version ? `Anyone can download it: ${plan.url}/latest says ${version}.` : `Warning: ${plan.url}/latest answered ${response.status} "${text.slice(0, 80)}".`;
} catch (error) {
  check = `Warning: couldn't read ${plan.url}/latest back: ${(error as Error).message}`;
}
process.stdout.write(`Published rendr ${version}. ${check}\nSet RENDR_DOWNLOAD_URL=${plan.url} on the website (Vercel → Settings → Environment Variables).\n`);
