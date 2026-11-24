import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { GPU_TASK_SOURCES, LORA_BASE_MODEL, LORA_TRAIN_STEPS, bootstrapScript, jobScript, parseBootLog } from "@rendr/core";

const OPTIONS = { blenderVersion: "5.2.2", idleStopMinutes: 15, maxRunHours: 6 };

test("the first-boot script gets rendr's values, fits in EC2 user data and parses as bash", () => {
  const script = bootstrapScript(OPTIONS);
  assert.match(script, /^BLENDER_VERSION="5\.2\.2"$/m);
  assert.match(script, /^BLENDER_SHA256="84098912789dc450e95697c4184fb8a90acbe5111c2ba4aede3fecb57806a168"$/m);
  assert.match(script, /^IDLE_MINUTES="15"$/m);
  assert.match(script, /^MAX_HOURS="6"$/m);
  assert.match(script, new RegExp(`^MODELS_COMMIT="${GPU_TASK_SOURCES.commit}"$`, "m"));
  assert.match(script, /^MODEL_RUNNER_SHA256="[0-9a-f]{64}"$/m);
  assert.match(script, /\/opt\/rendr\/model-runner/);
  assert.match(script, /\/opt\/rendr\/lora-train/);
  assert.match(script, /torch==2\.11\.0/);
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  assert.ok(Buffer.byteLength(script) <= 16 * 1024);
  execFileSync("bash", ["-n"], { input: script });
  const cloud = join(import.meta.dirname, "../../cloud");
  const sha = (name: string) => createHash("sha256").update(readFileSync(join(cloud, name))).digest("hex");
  assert.equal(sha("model-runner"), GPU_TASK_SOURCES.modelRunnerSha256);
  assert.equal(sha("lora-train"), GPU_TASK_SOURCES.loraTrainSha256);
  const trainer = readFileSync(join(cloud, "lora-train"), "utf8");
  assert.match(trainer, new RegExp(LORA_BASE_MODEL.replaceAll("/", "\\/")));
  assert.match(trainer, new RegExp(`DEFAULT_STEPS = ${LORA_TRAIN_STEPS}`));
});

test("the first-boot script rejects values that could break it", () => {
  assert.throws(() => bootstrapScript({ ...OPTIONS, blenderVersion: '5.2"; rm -rf /' }));
  assert.throws(() => bootstrapScript({ ...OPTIONS, blenderVersion: "4.0.0" }), /can't install Blender/);
  assert.throws(() => bootstrapScript({ ...OPTIONS, idleStopMinutes: 0 }));
  assert.throws(() => bootstrapScript({ ...OPTIONS, maxRunHours: 1.5 }));
});

test("the boot log parser finds markers anywhere in a console line", () => {
  const report = parseBootLog(
    [
      "[    5.1] cloud-init[700]: rendr-setup: GPU: NVIDIA L40S",
      "rendr-setup: GPU: NVIDIA L40S",
      "RENDR_CHECK cycles=ok",
      "[   80.2] RENDR_CHECK eevee=failed",
      "RENDR_SETUP_OK blender=5.2.2",
    ].join("\r\n"),
  );
  assert.deepEqual(report, { done: true, ok: true, checks: { cycles: "ok", eevee: "failed" }, progress: ["GPU: NVIDIA L40S"] });
});

test("the boot log parser reports failures and unfinished setups", () => {
  assert.deepEqual(parseBootLog("rendr-setup: Installing\nRENDR_SETUP_FAILED step failed at line 42"), {
    done: true,
    ok: false,
    failure: "step failed at line 42",
    checks: {},
    progress: ["Installing"],
  });
  assert.equal(parseBootLog("rendr-setup: Installing").done, false);
});

const JOB = { chunk: 1, video: true };

test("the render job script gets its chunk (its frames come from chunks.json), fits in EC2 user data and parses as bash", () => {
  const script = jobScript({ ...JOB, jobUrl: "https://rendr-1-us-east-1.s3.us-east-1.amazonaws.com/jobs/20261118-100000-a1b2" });
  assert.match(script, /^CHUNK="1"$/m);
  assert.match(script, /^VIDEO="1"$/m);
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  assert.ok(Buffer.byteLength(script) <= 16 * 1024);
  execFileSync("bash", ["-n"], { input: script });
});

test("the render job script refuses addresses that could break it", () => {
  const options = JOB;
  assert.throws(() => jobScript({ ...options, jobUrl: 'https://x.example/jobs/a"; reboot; "' }));
  assert.throws(() => jobScript({ ...options, jobUrl: "http://x.example/jobs/a" }));
});
