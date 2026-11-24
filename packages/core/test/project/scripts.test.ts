import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { blenderScriptsDir, jobScript, projectScript, taskScript } from "@rendr/core";

const PROJECT = "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/projects/p-20261118-100000-a1b2";
const TASK = "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/jobs/tasks/t-20261118-100000-a1b2";

function pythonPrograms(script: string): string[] {
  return [...script.matchAll(/cat > \/opt\/(rendr-[a-z]+\.py) <<'PYTHON'\n([\s\S]*?)\nPYTHON\n/g)].map((match) => match[2]!);
}

test("the project script names its project, fits in EC2 user data, parses, and switches the machine off if it crashes", () => {
  const script = projectScript({ projectUrl: PROJECT });
  assert.match(script, new RegExp(`^PROJECT_URL="${PROJECT.replaceAll(".", "\\.")}"$`, "m"));
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  // The scene goes up and down without being read into memory, and only this machine's runs are done.
  assert.match(script, /shutil\.copyfileobj/);
  assert.match(script, /owner == me/);
  assert.match(script, /PREVIEW_SAMPLES = 128/);
  assert.match(script, /shutdown -h now\n?$/);
  assert.ok(Buffer.byteLength(script) <= 16 * 1024);
  execFileSync("bash", ["-n"], { input: script });
  const programs = pythonPrograms(script);
  assert.equal(programs.length, 1);
  const dir = mkdtempSync(join(tmpdir(), "rendr-project-py-"));
  const file = join(dir, "rendr-project.py");
  writeFileSync(file, programs[0]!);
  execFileSync("python3", ["-m", "py_compile", file]);
});

test("the project script refuses an address that could break it", () => {
  assert.throws(() => projectScript({ projectUrl: 'https://x.example/projects/p"; reboot; "' }));
  assert.throws(() => projectScript({ projectUrl: "http://x.example/projects/p-20261118-100000-a1b2" }));
});

test("the Blender side that project and render machines share parses, and the render script carries it", () => {
  const helper = readFileSync(join(blenderScriptsDir(), "..", "cloud", "render-blender.py"), "utf8");
  const dir = mkdtempSync(join(tmpdir(), "rendr-helper-py-"));
  const file = join(dir, "render-blender.py");
  writeFileSync(file, helper);
  execFileSync("python3", ["-m", "py_compile", file]);
  const script = jobScript({ jobUrl: "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/jobs/20261118-100000-a1b2", chunk: 0, video: true });
  assert.ok(script.includes(helper.trimEnd()));
  assert.ok(Buffer.byteLength(script) <= 16 * 1024);
});

test("the GPU task script names the missing program, fits in EC2 user data, parses, and shuts the machine down", () => {
  const script = taskScript({ taskUrl: TASK, kind: "lora" });
  assert.match(script, /^KIND="lora"$/m);
  assert.match(script, /\/opt\/rendr\/lora-train/);
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  assert.match(script, /shutdown -h now\n?$/);
  assert.ok(Buffer.byteLength(script) <= 16 * 1024);
  execFileSync("bash", ["-n"], { input: script });
  const [program] = pythonPrograms(script);
  const dir = mkdtempSync(join(tmpdir(), "rendr-task-py-"));
  const file = join(dir, "rendr-task.py");
  writeFileSync(file, program!);
  execFileSync("python3", ["-m", "py_compile", file]);
  assert.throws(() => taskScript({ taskUrl: "http://x.example/jobs/tasks/t-20261118-100000-a1b2", kind: "model" }));
});
