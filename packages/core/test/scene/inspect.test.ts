import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

import { blenderScriptsDir, checkSceneFile, findBlender, runBlenderScript } from "@rendr/core";

function hasBlender(): boolean {
  try {
    execFileSync(findBlender(), ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const skip = hasBlender() ? false : "Blender isn't installed";
let dir = "";

async function makeScene(name: string, ...args: string[]): Promise<string> {
  const out = join(dir, name);
  await runBlenderScript({ script: join(blenderScriptsDir(), "make_test_scene.py"), args: [out, ...args] });
  return out;
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), "rendr-test-"));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("a fresh EEVEE scene is ready apart from the EEVEE warning", { skip }, async () => {
  const result = await checkSceneFile(await makeScene("eevee.blend", "--frames", "48"));
  assert.equal(result.report.engine, "BLENDER_EEVEE");
  assert.equal(result.report.frameEnd, 48);
  assert.equal(result.report.fps, 30);
  assert.equal(result.readyToRender, true);
  assert.deepEqual(result.issues.map((issue) => issue.code), ["eevee-unverified"]);
});

test("missing textures and unbaked cloth are caught", { skip }, async () => {
  const blend = await makeScene("broken.blend", "--engine", "CYCLES", "--missing-texture", "--unbaked-cloth");
  const result = await checkSceneFile(blend);
  const codes = result.issues.map((issue) => issue.code);
  assert.equal(result.readyToRender, false);
  assert.ok(codes.includes("missing-file"), codes.join(", "));
  assert.ok(codes.includes("sim-not-baked"), codes.join(", "));
});
