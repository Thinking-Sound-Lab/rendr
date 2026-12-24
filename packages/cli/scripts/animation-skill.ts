import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";

/*
 * Builds the 3D animation skill rendr sells on its own (apps/site/app/product/3d-animation-skill) into one zip:
 *
 *   dist/rendr-3d-animation.zip
 *     rendr-3d-animation/
 *       SKILL.md, README.md, references/rendr.md   the product's own (packages/cli/animation-skill)
 *       agents/, references/, scripts/             the rendr-animation skill's, so the two stay in step
 *
 * It works without a rendr account: SKILL.md keeps the film's record in a file, and references/rendr.md sends people
 * who choose rendr's voiceover or cloud GPU to subscribe. Dodo Payments delivers the zip to buyers, who
 * keep the version they bought: put a new zip on a new Dodo product (AGENTS.md, "The 3D animation skill").
 *
 * Usage: pnpm skill:build
 */

export const SKILL_NAME = "rendr-3d-animation";
const cli = join(import.meta.dirname, "..");
const SHARED = ["agents", "references", "scripts"];

/** Builds the zip in `into` and returns its path. */
export function buildAnimationSkill(into: string): string {
  const root = join(into, SKILL_NAME);
  const zip = `${root}.zip`;
  rmSync(root, { recursive: true, force: true });
  rmSync(zip, { force: true });
  mkdirSync(root, { recursive: true });
  for (const folder of SHARED) {
    cpSync(join(cli, "skills", "rendr-animation", folder), join(root, folder), {
      recursive: true, filter: source => !/__pycache__|\.DS_Store/.test(source),
    });
  }
  cpSync(join(cli, "animation-skill"), root, { recursive: true, filter: source => !source.endsWith(".DS_Store") });
  checkLinks(root);
  // The folder itself is at the top of the zip, which is how Claude takes an uploaded skill.
  execFileSync("zip", ["-qrX", zip, SKILL_NAME], { cwd: into });
  rmSync(root, { recursive: true });
  return zip;
}

/** A guide that names a missing file leaves the buyer's agent stuck, so the build stops instead. */
function checkLinks(root: string): void {
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".md")) continue;
    for (const [, link] of readFileSync(join(root, file), "utf8").matchAll(/\]\(([^)\s#]+)[^)]*\)/g)) {
      if (/^(https?|mailto):/.test(link!)) continue;
      const target = join(root, dirname(file), link!);
      if (relative(root, target).startsWith("..") || !existsSync(target)) throw new Error(`${file} links to ${link}, which isn't in the skill.`);
    }
  }
}

if (import.meta.main) {
  const dist = join(cli, "..", "..", "dist");
  mkdirSync(dist, { recursive: true });
  console.log(`Built ${buildAnimationSkill(dist)}`);
}
