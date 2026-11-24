import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { projectScript, taskScript } from "@rendr/core";

const PROJECT = "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/projects/p-20261118-100000-a1b2";
const TASK = "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/jobs/tasks/t-20261118-100000-a1b2";

function pythonPrograms(script: string): string[] {
  return [...script.matchAll(/cat > \/opt\/(rendr-[a-z]+\.py) <<'PYTHON'\n([\s\S]*?)\nPYTHON\n/g)].map((match) => match[2]!);
}

test("the project script gets its step, fits in EC2 user data, parses, and shuts the machine down", () => {
  const script = projectScript({ projectUrl: PROJECT, run: "r-20261118-100000-cd34", action: "preview", frame: 4 });
  assert.match(script, /^ACTION="preview"$/m);
  assert.match(script, /^FRAME="4"$/m);
  assert.match(script, /^RUN="r-20261118-100000-cd34"$/m);
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  assert.match(script, /scene\.render\.engine = "CYCLES"/);
  assert.match(script, /scene\.cycles\.samples = min\(scene\.cycles\.samples, 32\)/);
  assert.match(script, /shutil\.copyfileobj/);
  assert.doesNotMatch(script, /file\.read\(\)/);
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

test("the project script refuses values that could break it", () => {
  const run = "r-20261118-100000-cd34";
  assert.throws(() => projectScript({ projectUrl: 'https://x.example/projects/p"; reboot; "', run, action: "init" }));
  assert.throws(() => projectScript({ projectUrl: "http://x.example/projects/p-20261118-100000-a1b2", run, action: "init" }));
  assert.throws(() => projectScript({ projectUrl: PROJECT, run: "r-not-an-id", action: "init" }));
  assert.throws(() => projectScript({ projectUrl: PROJECT, run, action: "preview", frame: -1 }));
});

test("the GPU task script runs the LoRA trainer, fits in EC2 user data, parses, and shuts the machine down", () => {
  const script = taskScript({ taskUrl: TASK, kind: "lora" });
  assert.match(script, /^KIND="lora"$/m);
  assert.match(script, /\/opt\/rendr\/lora-train/);
  assert.match(script, /record\["name"\]/);
  assert.match(script, /weights\//);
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
