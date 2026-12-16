import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { bootstrapScript, jobScript, parseBootLog } from "@rendr/core";

const OPTIONS = { blenderVersion: "5.2.2", idleStopMinutes: 15, maxRunHours: 6 };

test("the first-boot script gets rendr's values, fits in EC2 user data and parses as bash", () => {
  const script = bootstrapScript(OPTIONS);
  assert.match(script, /^BLENDER_VERSION="5\.2\.2"$/m);
  assert.match(script, /^BLENDER_SHA256="84098912789dc450e95697c4184fb8a90acbe5111c2ba4aede3fecb57806a168"$/m);
  assert.match(script, /^IDLE_MINUTES="15"$/m);
  assert.match(script, /^MAX_HOURS="6"$/m);
  assert.doesNotMatch(script, /\{\{\w+\}\}/);
  assert.ok(Buffer.byteLength(script) <= 16 * 1024);
  execFileSync("bash", ["-n"], { input: script });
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

test("the optional MPFB check requires both a verified archive and a successful headless rig build", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rendr-addon-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = bootstrapScript(OPTIONS);
  const block = script.slice(script.indexOf("install_mpfb()"), script.indexOf('say "Installing the scratch disk'));
  assert.match(block, /local sha="[a-f0-9]{64}"/);
  assert.match(block, /--factory-startup -noaudio --disable-autoexec --python-exit-code 3/);
  assert.match(block, /HumanService\.add_builtin_rig/);
  // Stub downloads, filesystem changes and Blender. No local Blender or external requests.
  for (const mode of ["offline", "bad-hash", "install-error", "no-rig", "success"]) {
    const input = `set -euo pipefail
mode=${mode}
console() { echo "$*"; }
say() { :; }
curl() { [ "$mode" != offline ]; }
sha256sum() { read -r line && [ "$mode" != bad-hash ]; }
timeout() {
  echo blender-called >&3
  if [[ "$*" == *install-file* ]]; then
    [ "$mode" != install-error ]
  elif [ "$mode" = success ]; then
    echo RENDR_MPFB_READY
  fi
}
touch() { echo ready; }
rm() { :; }
exec 3>&1
${block.replaceAll("/var/log/rendr-mpfb.log", "setup.log")}`;
    const output = execFileSync("bash", ["-c", input], { cwd: dir, encoding: "utf8" });
    const report = parseBootLog(output);
    assert.equal(report.checks.mpfb, mode === "success" ? "ok" : "failed");
    assert.equal(output.includes("ready"), mode === "success");
    assert.equal(output.includes("blender-called"), !["offline", "bad-hash"].includes(mode));
  }
});
