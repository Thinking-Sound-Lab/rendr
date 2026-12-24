import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { buildAnimationSkill, SKILL_NAME } from "../scripts/animation-skill.ts";

const skip = ["zip", "unzip"].some(tool => spawnSync(tool, ["-v"]).status !== 0) && "zip or unzip unavailable";

test("the skill rendr sells unzips to one folder agents can load, and stays out of the free command", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-skill-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Building checks that every link in its guides leads to a file in it.
  const zip = buildAnimationSkill(root);
  execFileSync("unzip", ["-q", zip, "-d", root]);
  const files = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n");
  assert.ok(files.every(file => file.startsWith(`${SKILL_NAME}/`)));
  assert.ok(!files.some(file => /__pycache__|\.DS_Store/.test(file)));
  for (const file of ["README.md", "references/rendr.md", "scripts/local-blender.py", "scripts/align-voice.py"]) assert.ok(files.includes(`${SKILL_NAME}/${file}`), file);

  // Claude takes names of 64 characters and descriptions of 1,024 at most, and the folder must have the skill's name.
  const skill = readFileSync(join(root, SKILL_NAME, "SKILL.md"), "utf8");
  const header = skill.match(/^---\nname: ([a-z0-9-]{1,64})\ndescription: (.+)\n---\n/);
  assert.equal(header?.[1], SKILL_NAME);
  assert.ok(header![2]!.length <= 1024 && !/[<>]|: /.test(header![2]!));

  // cli:build ships these folders to everyone.
  for (const folder of ["skill", "skills"]) assert.ok(!existsSync(join(import.meta.dirname, "..", folder, SKILL_NAME)));
});

test("people who choose rendr's voiceover or cloud GPU are sent to subscribe", () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, "..", "animation-skill", file), "utf8");
  assert.match(read("SKILL.md"), /Will you provide the voiceover, or should Rendr generate it/);
  assert.match(read("SKILL.md"), /in Blender on your computer, or on Rendr's cloud GPU/);
  assert.match(read("references/rendr.md"), /https:\/\/rendr\.thinkingsoundlab\.com\/pricing/);
});
