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

/** A Python program from core's cloud/ folder compiles. */
function compiles(name: string): string {
  const source = readFileSync(join(blenderScriptsDir(), "..", "cloud", name), "utf8");
  const dir = mkdtempSync(join(tmpdir(), "rendr-py-"));
  writeFileSync(join(dir, name), source);
  execFileSync("python3", ["-m", "py_compile", join(dir, name)]);
  return source;
}

test("the project script downloads the machine's program, is small, parses, and switches the machine off if it ends", () => {
  const script = projectScript({ projectUrl: PROJECT });
  assert.match(script, new RegExp(`^PROJECT_URL="${PROJECT.replaceAll(".", "\\.")}"$`, "m"));
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  assert.match(script, /"\$PROJECT_URL\/machine\/project-machine\.py"/);
  assert.match(script, /shutdown -h now\n?$/);
  assert.ok(Buffer.byteLength(script) <= 8 * 1024, "far from EC2's 16 KB, since the program isn't in it");
  execFileSync("bash", ["-n"], { input: script });
});

test("the project script refuses an address that could break it", () => {
  assert.throws(() => projectScript({ projectUrl: 'https://x.example/projects/p"; reboot; "' }));
  assert.throws(() => projectScript({ projectUrl: "http://x.example/projects/p-20261118-100000-a1b2" }));
});

test("the programs machines download compile: the project machine's, and the Blender side it shares with render machines", () => {
  const program = compiles("project-machine.py");
  // The scene goes up and down without being read into memory, and only this machine's runs are done.
  assert.match(program, /shutil\.copyfileobj/);
  assert.match(program, /owner == me/);
  assert.match(program, /PREVIEW_SAMPLES = 128/);
  assert.match(compiles("render-blender.py"), /def still\(/);
  const script = jobScript({ jobUrl: "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/jobs/20261118-100000-a1b2", chunk: 0, video: true });
  assert.match(script, /call\("GET", "render-blender\.py", into="\/opt\/rendr-blender\.py"\)/);
  assert.ok(Buffer.byteLength(script) <= 12 * 1024, "well under EC2's 16 KB, since the Blender side isn't in it");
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

test("on rendr's GPU server, machines' files are at their storage proxy, and no other plain-http address passes", () => {
  assert.match(projectScript({ projectUrl: "http://127.0.0.1:8091/projects/p-20261118-100000-a1b2" }), /^PROJECT_URL="http:\/\/127\.0\.0\.1:8091\/projects\/p-20261118-100000-a1b2"$/m);
  assert.match(jobScript({ jobUrl: "http://127.0.0.1:8091/jobs/20261118-100000-a1b2", chunk: 0, video: false }), /^JOB_URL="http:\/\/127\.0\.0\.1:8091\/jobs\//m);
  assert.match(taskScript({ taskUrl: "http://127.0.0.1:8091/jobs/tasks/t-20261118-100000-a1b2", kind: "model" }), /127\.0\.0\.1:8091/);
  for (const url of ["http://127.0.0.1:8092/projects/p-1", "http://localhost:8091/projects/p-1", "http://127.0.0.1:8091/projects/p 1"]) {
    assert.throws(() => projectScript({ projectUrl: url }), /Unsafe/, url);
  }
});
