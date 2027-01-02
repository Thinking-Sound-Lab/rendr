import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";

/*
 * Builds the five skills rendr sells together, once (apps/site/lib/skill.ts), into one zip:
 *
 *   dist/rendr-skills.zip
 *     rendr-skills/
 *       README.md                                    packages/cli/animation-skill's
 *       rendr-3d-animation/
 *         SKILL.md, references/rendr.md              the product's own (packages/cli/animation-skill)
 *         agents/, references/, scripts/             the rendr-animation skill's, so the two stay in step
 *       stickman/, cobalt-reels/, crimson-studio-reels/, cutalike/      as the rendr command ships them
 *
 * They work without a rendr account: rendr-3d-animation's SKILL.md keeps the film's record in a file, it and stickman send
 * people who choose rendr's voiceover or cloud GPU to subscribe, and the other three use neither. Dodo Payments delivers the zip to buyers, who
 * keep the version they bought: a new zip is a new entitlement on the same Dodo product (AGENTS.md, "The skills on their own").
 *
 * Usage: pnpm skill:build
 */

export const BUNDLE_NAME = "rendr-skills";
export const SKILL_NAME = "rendr-3d-animation";
/** The skills it sells as the rendr command ships them. */
const SHIPPED = ["stickman", "cobalt-reels", "crimson-studio-reels", "cutalike"] as const;
export const SOLD_SKILLS = [SKILL_NAME, ...SHIPPED] as const;
const cli = join(import.meta.dirname, "..");
const SHARED = ["agents", "references", "scripts"];
// Nothing Python, Finder or a film drawn in the stickman skill's example left behind.
const filter = (source: string) => !/__pycache__|\.DS_Store|stickman[\\/]example[\\/]build/.test(source);

/** Builds the zip in `into` and returns its path. */
export function buildAnimationSkill(into: string): string {
  const root = join(into, BUNDLE_NAME);
  const zip = `${root}.zip`;
  rmSync(root, { recursive: true, force: true });
  rmSync(zip, { force: true });
  const animation = join(root, SKILL_NAME);
  mkdirSync(animation, { recursive: true });
  for (const folder of SHARED) {
    cpSync(join(cli, "skills", "rendr-animation", folder), join(animation, folder), { recursive: true, filter });
  }
  cpSync(join(cli, "animation-skill"), animation, { recursive: true, filter });
  renameSync(join(animation, "README.md"), join(root, "README.md"));
  for (const skill of SHIPPED) cpSync(join(cli, "skills", skill), join(root, skill), { recursive: true, filter });
  // Each skill's folder is installed on its own, so its links must stay inside it.
  for (const skill of SOLD_SKILLS) checkLinks(join(root, skill));
  // One folder at the top, so unzipping gives the same folders whatever opens it.
  execFileSync("zip", ["-qrX", zip, BUNDLE_NAME], { cwd: into });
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
