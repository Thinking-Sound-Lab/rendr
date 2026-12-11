import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * The version the next release gets (.github/workflows/release.yml): the newest vX.Y.Z tag with its patch raised, or
 * packages/cli/package.json's version when that's newer (raise the major or minor there by hand). Every merge to main
 * is a release, and a version is never used twice: published files never change (scripts/release.ts).
 *
 *   node packages/cli/scripts/next-version.ts   prints e.g. 0.1.3
 */

const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;

function parts(version: string): [number, number, number] {
  const match = RELEASE.exec(version);
  if (!match) throw new Error(`${version} isn't a release version like 1.2.3`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compare(a: string, b: string): number {
  const [x, y] = [parts(a), parts(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The release after the newest of `tags` (vX.Y.Z; others are ignored), or `base` when it's newer than all of them. */
export function nextVersion(base: string, tags: string[]): string {
  parts(base);
  const released = tags.filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).map((tag) => tag.slice(1));
  if (released.length === 0) return base;
  const newest = released.sort(compare).at(-1)!;
  if (compare(base, newest) > 0) return base;
  const [major, minor, patch] = parts(newest);
  return `${major}.${minor}.${patch + 1}`;
}

if (import.meta.main) {
  const base: string = JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8")).version;
  const tags = execFileSync("git", ["tag", "--list", "v*"], { encoding: "utf8" }).split("\n").filter(Boolean);
  process.stdout.write(`${nextVersion(base, tags)}\n`);
}
