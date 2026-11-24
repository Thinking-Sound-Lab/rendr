import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";

import { blenderScriptsDir, findBlender, jobScript, runBlenderScript } from "@rendr/core";

/* Runs cloud/render-job.sh's programs as machines on this computer, against a stand-in for the job's bucket. */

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
let jobUrl = "";

/**
 * The job's bucket as machines see it, checked on AWS: they can't list, so a missing file is 403, and their
 * requests aren't signed, so S3 turns down conditional writes (If-None-Match) with 400.
 */
function standInStore(root: string): Server {
  return createServer((request, response) => {
    const file = join(root, decodeURIComponent(request.url!));
    if (request.method === "GET") {
      if (!existsSync(file)) return void response.writeHead(403).end();
      return void response.end(readFileSync(file));
    }
    const body: Buffer[] = [];
    request.on("data", (part: Buffer) => body.push(part));
    request.on("end", () => {
      if (request.headers["if-none-match"] || request.headers["if-match"]) return void response.writeHead(400).end();
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(body));
      response.end();
    });
  });
}

/** A machine's folder: the job's programs, pointed at its own /scratch and /opt, and a fake nvidia-smi. */
function machine(name: string, gpu: string): { root: string; env: NodeJS.ProcessEnv } {
  const root = join(dir, name);
  const bin = join(root, "bin");
  for (const folder of ["opt", "scratch", "bin"]) mkdirSync(join(root, folder), { recursive: true });
  const script = jobScript({ jobUrl: "https://rendr-1.s3.us-east-1.amazonaws.com/jobs/job", chunk: 0, video: true });
  for (const [, file, body] of script.matchAll(/cat > \/opt\/(rendr-[a-z]+\.py) <<'PYTHON'\n([\s\S]*?)\nPYTHON\n/g)) {
    writeFileSync(join(root, "opt", file!), body!.replaceAll("/scratch", join(root, "scratch")).replaceAll("/opt/", `${join(root, "opt")}/`));
  }
  writeFileSync(join(bin, "blender"), `#!/bin/sh\nPATH="${process.env.PATH}" exec "${findBlender()}" "$@"\n`);
  writeFileSync(join(bin, "nvidia-smi"), `#!/bin/sh\necho "${gpu}"\n`);
  for (const file of ["blender", "nvidia-smi"]) chmodSync(join(bin, file), 0o755);
  return { root, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
}

/** Runs the job like the machine does, its output going to job.log in the machine's folder. */
function run(machine: { root: string; env: NodeJS.ProcessEnv }, args: string[]): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const log = openSync(join(machine.root, "job.log"), "w");
    const child = spawn("python3", ["-I", join(machine.root, "opt", "rendr-job.py"), jobUrl, ...args], { env: machine.env, stdio: ["ignore", log, log] });
    child.on("error", reject).on("exit", (code) => {
      closeSync(log);
      resolve(code);
    });
  });
}

function stored(key: string): string {
  return readFileSync(join(dir, "store", "job", key), "utf8");
}

before(async () => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), "rendr-job-"));
  const scene = join(dir, "shot.blend");
  await runBlenderScript({ script: join(blenderScriptsDir(), "make_test_scene.py"), args: [scene, "--frames", "6", "--size", "160x90", "--video"] });
  mkdirSync(join(dir, "store", "job", "scene"), { recursive: true });
  copyFileSync(scene, join(dir, "store", "job", "scene", "scene.blend"));
  writeFileSync(join(dir, "store", "job", "scene", "manifest.json"), JSON.stringify({ blend: "shot.blend", files: [] }));
  copyFileSync(join(blenderScriptsDir(), "..", "cloud", "render-blender.py"), join(dir, "store", "job", "render-blender.py"));
  store = standInStore(join(dir, "store"));
  await new Promise<void>((resolve) => store.listen(0, "127.0.0.1", resolve));
  jobUrl = `http://127.0.0.1:${(store.address() as AddressInfo).port}/job`;
});
after(() => {
  store?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test("two machines wait for their frames, render them, and the last to finish makes the scene's video", { skip }, async () => {
  const gpu = "GPU 0: NVIDIA RTX PRO 6000 (UUID: GPU-1)";
  const machines = [machine("m0", gpu), machine("m1", gpu)];
  // Chunk, video. rendr says which frames each renders once it has started them all.
  const running = Promise.all([run(machines[0]!, ["0", "1"]), run(machines[1]!, ["1", "1"])]);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  writeFileSync(join(dir, "store", "job", "chunks.json"), JSON.stringify({ start: 1, end: 6, step: 1, chunks: [[1, 3], [4, 6]] }));
  const codes = await running;

  assert.deepEqual(codes, [0, 0]);
  assert.deepEqual([stored("chunks/0.status"), stored("chunks/1.status"), stored("video.status")], ["done", "done", "done"]);
  assert.equal(readdirSync(join(dir, "store", "job", "frames")).length, 6);
  assert.deepEqual(readdirSync(join(dir, "store", "job", "video")), ["shot-0001-0006.mp4"]);
  assert.equal(stored("video/shot-0001-0006.mp4").slice(4, 8), "ftyp");
  assert.equal(machines.filter((one) => existsSync(join(one.root, "scratch", "video"))).length, 1, "one machine made the video");
  for (const one of machines) assert.equal(readFileSync(join(one.root, "job.log"), "utf8"), "", "no errors on either machine");
  // When each frame was written, for rendr's next estimate.
  const times = JSON.parse(stored("chunks/1.times"));
  assert.equal(times.frames.length, 3);
  assert.ok(times.started <= times.rendering && times.rendering <= times.frames[0], JSON.stringify(times));
});

test("a machine without a working GPU renders nothing and says why", { skip }, async () => {
  assert.equal(await run(machine("m2", ""), ["2", "0"]), 0);
  assert.match(stored("chunks/2.status"), /^failed this machine's GPU isn't working/);
  assert.equal(existsSync(join(dir, "m2", "scratch", "job")), false);
});
