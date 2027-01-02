import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { buildAnimationSkill, BUNDLE_NAME, SKILL_NAME, SOLD_SKILLS } from "../scripts/animation-skill.ts";

const skip = ["zip", "unzip"].some(tool => spawnSync(tool, ["-v"]).status !== 0) && "zip or unzip unavailable";

test("the zip rendr sells holds all five skills in folders agents can load, and its own skill stays out of the free command", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-skill-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Building checks that every link in its guides leads to a file in it.
  const zip = buildAnimationSkill(root);
  execFileSync("unzip", ["-q", zip, "-d", root]);
  const files = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n");
  assert.ok(files.every(file => file.startsWith(`${BUNDLE_NAME}/`)));
  assert.ok(!files.some(file => /__pycache__|\.DS_Store|example\/build/.test(file)));
  for (const file of [
    "README.md", `${SKILL_NAME}/references/rendr.md`, `${SKILL_NAME}/scripts/local-blender.py`, `${SKILL_NAME}/scripts/align-voice.py`,
    "stickman/references/own-computer.md", "stickman/scripts/film.py", "stickman/scripts/desk.py", "stickman/studio/index.html", "stickman/references/desk.md", "stickman/kit/index.js", "stickman/kit/vendor/three-LICENSE.txt",
    "stickman/example/film.js", "stickman/fonts/LibreFranklin-Black.ttf", "cobalt-reels/scripts/cobalt.py", "cobalt-reels/assets/OFL.txt",
    "crimson-studio-reels/scripts/studio.py", "crimson-studio-reels/assets/montserrat-OFL.txt", "cutalike/scripts/reel.py", "cutalike/assets/fonts/Inter-OFL.txt",
  ]) assert.ok(files.includes(`${BUNDLE_NAME}/${file}`), file);

  const readme = readFileSync(join(root, BUNDLE_NAME, "README.md"), "utf8");
  for (const name of SOLD_SKILLS) assert.ok(readme.includes(`- **\`${name}\`**`), `README.md on ${name}`);

  // Claude takes names of 64 characters and descriptions of 1,024 at most, and the folder must have the skill's name.
  for (const name of SOLD_SKILLS) {
    const skill = readFileSync(join(root, BUNDLE_NAME, name, "SKILL.md"), "utf8");
    const header = skill.match(/^---\nname: ([a-z0-9-]{1,64})\ndescription: (.+)\n---\n/);
    assert.equal(header?.[1], name);
    assert.ok(header![2]!.length <= 1024 && !/[<>]|: /.test(header![2]!), name);
  }

  // cli:build ships these folders to everyone.
  for (const folder of ["skill", "skills"]) assert.ok(!existsSync(join(import.meta.dirname, "..", folder, SKILL_NAME)));
});

test("people who choose rendr's voiceover or cloud GPU are sent to subscribe", () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, "..", "animation-skill", file), "utf8");
  assert.match(read("SKILL.md"), /Will you provide the voiceover, or should Rendr generate it/);
  assert.match(read("SKILL.md"), /in Blender on your computer, or on Rendr's cloud GPU/);
  assert.match(read("references/rendr.md"), /https:\/\/rendr\.thinkingsoundlab\.com\/pricing/);
});
