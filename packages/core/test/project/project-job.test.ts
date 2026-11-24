import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";

import { blenderScriptsDir, findBlender, projectScript } from "@rendr/core";

/*
 * Runs cloud/project-job.sh's program as a project's machine on this computer, against a stand-in for the bucket,
 * with this computer's Blender. It does steps one after another, as rendr hands them to it.
 */

function runs(command: string, args: string[]): boolean {
  try {
    execFileSync(command, args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const skip = !runs(findBlender(), ["--version"]) ? "Blender isn't installed" : !runs("python3", ["--version"]) ? "python3 isn't installed" : false;
const ME = "i-test";
let dir = "";
let store: Server;
let projectUrl = "";
let worker: ChildProcess | undefined;
let exited: Promise<number | null>;

/** S3's ETag for a file put in one part: its MD5, quoted. */
function etag(data: Buffer): string {
  return `"${createHash("md5").update(data).digest("hex")}"`;
}

/** The bucket as machines see it: they can't list, so a missing file is 403. It has S3's ETags and 304s. */
function standIn(root: string): Server {
  return createServer((request, response) => {
    const file = join(root, decodeURIComponent(request.url!));
    if (request.method === "GET") {
      if (!existsSync(file)) return void response.writeHead(403).end();
      const data = readFileSync(file);
      if (request.headers["if-none-match"] === etag(data)) return void response.writeHead(304).end();
      return void response.writeHead(200, { ETag: etag(data) }).end(data);
    }
    const body: Buffer[] = [];
    request.on("data", (part: Buffer) => body.push(part));
    request.on("end", () => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(body));
      response.writeHead(200, { ETag: etag(Buffer.concat(body)) }).end();
    });
  });
}

function project(key: string): string {
  return join(dir, "store", "project", key);
}

function put(key: string, text: string): void {
  mkdirSync(dirname(project(key)), { recursive: true });
  writeFileSync(project(key), text);
}

/** What rendr does to hand the machine a step: the run's files, then the project naming it. */
function hand(run: string, action: string, extra: Record<string, unknown> = {}, owner = ME): void {
  put(`runs/${run}/run.json`, JSON.stringify({ id: run, projectId: "p-1", action, machineId: owner, ...extra }));
  put("project.json", JSON.stringify({ id: "p-1", latestRun: run }));
}

/** The run's status once the machine has finished it. */
async function finished(run: string, timeoutMs = 120_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = existsSync(project(`runs/${run}/status`)) ? readFileSync(project(`runs/${run}/status`), "utf8") : "";
    if (status === "done" || status.startsWith("failed")) return status;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`${run} didn't finish`);
}

before(async () => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), "rendr-project-job-"));
  store = standIn(join(dir, "store"));
  await new Promise<void>((resolve) => store.listen(0, "127.0.0.1", resolve));
  projectUrl = `http://127.0.0.1:${(store.address() as AddressInfo).port}/project`;
  // This computer's GPU may not render in the background (Metal and EEVEE can't, from some processes), so its
  // Blender side renders with Cycles on the CPU at 2 samples. The rest of cloud/render-blender.py runs as it is.
  const helper = readFileSync(join(blenderScriptsDir(), "..", "cloud", "render-blender.py"), "utf8");
  const cpu = "def use_gpu():\n    render.engine = 'CYCLES'\n    scene.cycles.device = 'CPU'\n    scene.cycles.samples = 2\n    return\n";
  assert.ok(helper.includes("def use_gpu():\n"));
  put("machine/render-blender.py", helper.replace("def use_gpu():\n", cpu));

  const root = join(dir, "machine");
  mkdirSync(join(root, "bin"), { recursive: true });
  writeFileSync(join(root, "bin", "blender"), `#!/bin/sh\nPATH="${process.env.PATH}" exec "${findBlender()}" "$@"\n`);
  chmodSync(join(root, "bin", "blender"), 0o755);
  // What the machine's startup script downloads and runs.
  assert.match(projectScript({ projectUrl: "https://rendr-1.s3.us-east-1.amazonaws.com/projects/p-20261118-100000-aaaa" }), /machine\/project-machine\.py/);
  const program = readFileSync(join(blenderScriptsDir(), "..", "cloud", "project-machine.py"), "utf8");
  const local = program.replaceAll("/scratch", join(root, "scratch")).replaceAll("/run/rendr-busy", join(root, "busy")).replaceAll("/var/log/", join(root, "log-"));
  writeFileSync(join(root, "rendr-project.py"), local);
  worker = spawn("python3", ["-I", join(root, "rendr-project.py"), projectUrl], {
    env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}`, RENDR_MACHINE_ID: ME, RENDR_EXIT_IDLE_SECONDS: "20" },
    stdio: ["ignore", "inherit", "inherit"],
  });
  exited = new Promise((resolve) => worker!.on("exit", resolve));
});

after(() => {
  worker?.kill();
  store?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** A .blend starts with "BLENDER", or with zstd's magic number when Blender compressed it (5.x does by default). */
function isBlend(file: Buffer): boolean {
  return file.subarray(0, 7).toString() === "BLENDER" || file.subarray(0, 4).equals(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]));
}

test("one machine does a project's steps in turn: init, exec, preview and render", { skip }, async () => {
  hand("r-1", "init");
  assert.equal(await finished("r-1"), "done");
  assert.ok(isBlend(readFileSync(project("scene.blend"))));
  assert.equal(existsSync(join(dir, "machine", "busy")), false, "the idle timer may switch it off between steps");

  // A small scene, and an image loaded from the machine's disk, which must go into the saved scene.
  put(
    "runs/r-2/script.py",
    "import bpy, os, tempfile\nprint('RENDR_EXEC_OK')\nscene = bpy.context.scene\n" +
      "scene.render.resolution_x, scene.render.resolution_y = 32, 18\nscene.frame_start, scene.frame_end = 1, 2\n" +
      "bpy.ops.mesh.primitive_cube_add(size=0.2)\n" +
      "path = os.path.join(tempfile.mkdtemp(), 'tex.png')\n" +
      "made = bpy.data.images.new('made', 4, 4)\nmade.filepath_raw = path\nmade.file_format = 'PNG'\nmade.save()\nbpy.data.images.remove(made)\n" +
      "bpy.data.images.load(path).use_fake_user = True\n",
  );
  hand("r-2", "exec");
  assert.equal(await finished("r-2"), "done");
  assert.match(readFileSync(project("runs/r-2/stdout"), "utf8"), /RENDR_EXEC_OK/);

  put("runs/r-3/script.py", "import bpy\nprint('RENDR_PACKED', sorted(image.name for image in bpy.data.images if image.packed_file))\n");
  hand("r-3", "exec");
  assert.equal(await finished("r-3"), "done");
  assert.match(readFileSync(project("runs/r-3/stdout"), "utf8"), /RENDR_PACKED \['tex\.png'\]/, "the next step's Blender has the image");

  const scene = readFileSync(project("scene.blend"));
  hand("r-4", "preview", { frame: 1 });
  assert.equal(await finished("r-4"), "done");
  assert.ok(readFileSync(project("runs/r-4/preview.png")).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
  assert.deepEqual(readFileSync(project("scene.blend")), scene, "a preview doesn't change the scene");

  hand("r-5", "render");
  assert.equal(await finished("r-5"), "done");
  assert.deepEqual(JSON.parse(readFileSync(project("runs/r-5/render.json"), "utf8")), { video: false, start: 1, end: 2, step: 1 });
  assert.equal(readdirSync(project("runs/r-5/frames")).length, 2);
  assert.equal(existsSync(join(dir, "machine", "scratch", "project", "runs", "r-5")), false, "uploaded frames leave the machine's disk");
});

test("a script that saves the scene and then fails doesn't change the scene the next step opens", { skip }, async () => {
  put(
    "runs/r-12/script.py",
    "import bpy\nbpy.context.scene.collection.objects.link(bpy.data.objects.new('Leak', None))\nbpy.ops.wm.save_mainfile()\nraise RuntimeError('half done')\n",
  );
  hand("r-12", "exec");
  assert.match(await finished("r-12"), /^failed/);
  put("runs/r-13/script.py", "import bpy\nprint('RENDR_LEAK', 'Leak' in bpy.data.objects)\n");
  hand("r-13", "exec");
  assert.equal(await finished("r-13"), "done");
  assert.match(readFileSync(project("runs/r-13/stdout"), "utf8"), /RENDR_LEAK False/);
});

test("the machine leaves other machines' runs alone, and a run cancelled before it starts isn't run", { skip }, async () => {
  hand("r-6", "preview", {}, "i-other");
  await new Promise((resolve) => setTimeout(resolve, 3000));
  assert.equal(existsSync(project("runs/r-6/status")), false);

  put("runs/r-7/cancel", "cancel");
  hand("r-7", "preview");
  assert.equal(await finished("r-7"), "failed cancelled");
  assert.equal(existsSync(project("runs/r-7/preview.png")), false);
});

test("a render of a scene that saves a video makes the video from its frames", { skip }, async () => {
  put(
    "runs/r-10/script.py",
    "import bpy\nscene = bpy.context.scene\nsettings = scene.render.image_settings\nsettings.media_type = 'VIDEO'\n" +
      "scene.render.ffmpeg.format = 'MPEG4'\nscene.render.ffmpeg.codec = 'H264'\n",
  );
  hand("r-10", "exec");
  assert.equal(await finished("r-10"), "done");
  hand("r-11", "render");
  assert.equal(await finished("r-11"), "done");
  assert.equal(JSON.parse(readFileSync(project("runs/r-11/render.json"), "utf8")).video, true);
  assert.equal(readFileSync(project("runs/r-11/video.status"), "utf8"), "done");
  assert.deepEqual(readdirSync(project("runs/r-11/video")), ["scene-0001-0002.mp4"]);
  assert.equal(readFileSync(project("runs/r-11/video/scene-0001-0002.mp4")).subarray(4, 8).toString(), "ftyp");
});

test("a run asked to stop stops Blender, and the machine takes the next step", { skip }, async () => {
  put("runs/r-8/script.py", "import time\nwhile True:\n    time.sleep(1)\n");
  hand("r-8", "exec");
  await new Promise((resolve) => setTimeout(resolve, 6000));
  put("runs/r-8/cancel", "cancel");
  assert.equal(await finished("r-8", 30_000), "failed cancelled");

  hand("r-9", "preview");
  assert.equal(await finished("r-9"), "done");
  // With nothing more to do it stops (on a machine, the idle timer switches it off instead).
  assert.equal(await exited, 0);
});
