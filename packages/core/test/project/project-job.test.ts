import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";

import { findBlender, projectScript } from "@rendr/core";

/* Runs cloud/project-job.sh's program as a machine on this computer, against a stand-in for the bucket. */

function runs(command: string, args: string[]): boolean {
  try {
    execFileSync(command, args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const skip = !runs(findBlender(), ["--version"]) ? "Blender isn't installed" : !runs("python3", ["--version"]) ? "python3 isn't installed" : false;
let dir = "";
let store: Server;
let projectUrl = "";
let program = "";

function standIn(root: string): Server {
  return createServer((request, response) => {
    const file = join(root, decodeURIComponent(request.url!));
    if (request.method === "GET") {
      try {
        return void response.end(readFileSync(file));
      } catch {
        return void response.writeHead(403).end();
      }
    }
    const body: Buffer[] = [];
    request.on("data", (part: Buffer) => body.push(part));
    request.on("end", () => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(body));
      response.end();
    });
  });
}

function machine(): { root: string; env: NodeJS.ProcessEnv } {
  const root = join(dir, "machine");
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "blender"), `#!/bin/sh\nPATH="${process.env.PATH}" exec "${findBlender()}" "$@"\n`);
  chmodSync(join(bin, "blender"), 0o755);
  const body = program.replaceAll("/scratch", join(root, "scratch"));
  writeFileSync(join(root, "rendr-project.py"), body);
  return { root, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
}

function run(action: string, frame = ""): Promise<number | null> {
  const one = machine();
  return new Promise((resolve, reject) => {
    const child = spawn("python3", ["-I", join(one.root, "rendr-project.py"), projectUrl, "r-20261118-100000-aaaa", action, frame], {
      env: one.env,
      stdio: "inherit",
    });
    child.on("error", reject).on("exit", resolve);
  });
}

function stored(key: string): Buffer {
  return readFileSync(join(dir, "store", "project", key));
}

before(async () => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), "rendr-project-job-"));
  const script = projectScript({
    projectUrl: "https://rendr-1.s3.us-east-1.amazonaws.com/projects/p-20261118-100000-aaaa",
    run: "r-20261118-100000-aaaa",
    action: "init",
  });
  program = script.match(/cat > \/opt\/rendr-project\.py <<'PYTHON'\n([\s\S]*?)\nPYTHON\n/)?.[1] ?? "";
  store = standIn(join(dir, "store"));
  await new Promise<void>((resolve) => store.listen(0, "127.0.0.1", resolve));
  projectUrl = `http://127.0.0.1:${(store.address() as AddressInfo).port}/project`;
});

after(() => {
  store?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test("init saves a scene, exec runs bpy and saves, and preview renders one frame", { skip }, async () => {
  assert.equal(await run("init"), 0);
  assert.equal(stored("runs/r-20261118-100000-aaaa/status").toString(), "done");
  assert.equal(stored("scene.blend").subarray(0, 7).toString(), "BLENDER");

  const script = "import bpy\nprint('RENDR_EXEC_OK')\nscene = bpy.context.scene\nscene.render.resolution_x = 32\nscene.render.resolution_y = 32\nbpy.ops.mesh.primitive_cube_add(size=0.2)\n";
  mkdirSync(join(dir, "store", "project", "runs", "r-20261118-100000-aaaa"), { recursive: true });
  writeFileSync(join(dir, "store", "project", "runs", "r-20261118-100000-aaaa", "script.py"), script);
  assert.equal(await run("exec"), 0);
  assert.equal(stored("runs/r-20261118-100000-aaaa/status").toString(), "done");
  assert.match(stored("runs/r-20261118-100000-aaaa/stdout").toString(), /RENDR_EXEC_OK/);
  assert.ok(stored("scene.blend").length > 7);

  const scene = stored("scene.blend");
  assert.equal(await run("preview", "1"), 0);
  assert.equal(stored("runs/r-20261118-100000-aaaa/status").toString(), "done");
  assert.equal(stored("runs/r-20261118-100000-aaaa/preview.png").subarray(0, 4).toString(), "\x89PNG");
  assert.deepEqual(stored("scene.blend"), scene);
});
