import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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
/** PUTs the stand-in turns down, as if storage were out of reach for them. */
const refused = new Set<string>();
let startWorker: (id: string) => { process: ChildProcess; exited: Promise<number | null>; errors: () => string };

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
      if (refused.has(decodeURIComponent(request.url!))) return void response.writeHead(403).end();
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

/** The project's record, beyond its id and latest run: its scene's folder, for one. */
let projectExtra: Record<string, unknown> = {};

/** What rendr does to hand the machine a step: the run's files, then the project naming it. */
function hand(run: string, action: string, extra: Record<string, unknown> = {}, owner = ME): void {
  put(`runs/${run}/run.json`, JSON.stringify({ id: run, projectId: "p-1", action, machineId: owner, ...extra }));
  put("project.json", JSON.stringify({ id: "p-1", latestRun: run, ...projectExtra }));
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
  writeFileSync(join(root, "machine.env"), "IDLE_MINUTES=15\nMAX_HOURS=6\nBLENDER_VERSION=5.2.2\n");
  const local = program
    .replaceAll("/scratch", join(root, "scratch"))
    .replaceAll("/run/rendr-busy", join(root, "busy"))
    .replaceAll("/var/log/", join(root, "log-"))
    .replaceAll("/etc/rendr/machine.env", join(root, "machine.env"));
  writeFileSync(join(root, "rendr-project.py"), local);
  startWorker = (id) => {
    const child = spawn("python3", ["-I", join(root, "rendr-project.py"), projectUrl], {
      env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}`, RENDR_MACHINE_ID: id, RENDR_EXIT_IDLE_SECONDS: "20" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let errors = "";
    child.stderr!.on("data", (part: Buffer) => (errors += part.toString()));
    return { process: child, exited: new Promise((resolve) => child.on("exit", resolve)), errors: () => errors };
  };
  ({ process: worker, exited } = startWorker(ME));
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
  assert.deepEqual(JSON.parse(readFileSync(project(`machines/${ME}.json`), "utf8")), { idleMinutes: 15, maxHours: 6 }, "its image's limits, for rendr");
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
  const work = join(dir, "machine", "scratch", "project");
  assert.equal(statSync(join(work, "step", "scene.blend")).ino, statSync(join(work, "scene.blend")).ino, "a preview opens the scene through a link, not a copy");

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

test("what a step bakes next to the scene is there for the next step on the machine", { skip }, async () => {
  put("runs/r-14/script.py", "import bpy, os\npath = bpy.path.abspath('//bake/marker')\nos.makedirs(os.path.dirname(path), exist_ok=True)\nopen(path, 'w').write('baked')\n");
  hand("r-14", "exec");
  assert.equal(await finished("r-14"), "done");
  put("runs/r-15/script.py", "import bpy, os\nprint('RENDR_BAKED', os.path.exists(bpy.path.abspath('//bake/marker')))\n");
  hand("r-15", "exec");
  assert.equal(await finished("r-15"), "done");
  assert.match(readFileSync(project("runs/r-15/stdout"), "utf8"), /RENDR_BAKED True/);
});

/** What `rendr project upload` leaves in storage: the files, then the list the machine reads. */
const uploaded: Record<string, { size: number; sha256: string }> = {};
function upload(path: string, data: Buffer): void {
  mkdirSync(dirname(project(`files/${path}`)), { recursive: true });
  writeFileSync(project(`files/${path}`), data);
  uploaded[path] = { size: data.length, sha256: createHash("sha256").update(data).digest("hex") };
  put("files.json", JSON.stringify({ files: uploaded }));
}

/** A character .blend with a collection of these objects, and a texture, made with this computer's Blender. */
function character(objects: string[]): { blend: Buffer; png: Buffer } {
  const out = mkdtempSync(join(dir, "made-"));
  const code = [
    "import bpy, sys",
    "out = sys.argv[-1]",
    "bpy.ops.wm.read_factory_settings(use_empty=True)",
    "image = bpy.data.images.new('wood', 4, 4)",
    "image.filepath_raw = out + '/wood.png'",
    "image.file_format = 'PNG'",
    "image.save()",
    "collection = bpy.data.collections.new('Mia')",
    "bpy.context.scene.collection.children.link(collection)",
    ...objects.map((name) => `collection.objects.link(bpy.data.objects.new(${JSON.stringify(name)}, None))`),
    "bpy.ops.wm.save_as_mainfile(filepath=out + '/mia.blend')",
  ].join("\n");
  execFileSync(findBlender(), ["-b", "--factory-startup", "--python-expr", code, "--", out], { stdio: "ignore" });
  return { blend: readFileSync(join(out, "mia.blend")), png: readFileSync(join(out, "wood.png")) };
}

test("the project's uploaded files are beside the scene: linked, not packed, and fetched again when they change", { skip }, async () => {
  const made = character(["MiaBody"]);
  upload("chars/mia.blend", made.blend);
  upload("tex/wood.png", made.png);

  put(
    "runs/r-20/script.py",
    [
      "import bpy",
      "with bpy.data.libraries.load('//chars/mia.blend', link=True, relative=True) as (source, linked):",
      "    linked.collections = ['Mia']",
      "bpy.context.scene.collection.children.link(linked.collections[0])",
      "bpy.data.images.load('//tex/wood.png').use_fake_user = True",
      "ghost = bpy.data.images.new('ghost', 4, 4)",
      "ghost.source = 'FILE'",
      "ghost.filepath = '//tex/ghost.png'",
      "ghost.use_fake_user = True",
    ].join("\n"),
  );
  hand("r-20", "exec");
  assert.equal(await finished("r-20"), "done");
  const said = readFileSync(project("runs/r-20/stdout"), "utf8");
  assert.match(said, /^rendr: /, "what rendr noticed comes first, whatever Blender printed after it");
  assert.match(said, /rendr: the scene uses files that aren't on this machine: \/\/tex\/ghost\.png\. Upload them with rendr project upload/);
  assert.doesNotMatch(said, /aren't on this machine: [^\n]*(mia|wood)/);
  assert.match(readFileSync(project("runs/r-20/notes"), "utf8"), /rendr: the scene uses files that aren't on this machine: \/\/tex\/ghost\.png/, "and status reads it on its own");

  const look = [
    "import bpy",
    "print('RENDR_LIBS', [(lib.filepath, lib.packed_file is not None) for lib in bpy.data.libraries])",
    "print('RENDR_WOOD', bpy.data.images['wood.png'].packed_file is not None, bpy.data.images['wood.png'].filepath)",
    "print('RENDR_OBJECTS', sorted(obj.name for obj in bpy.data.objects if obj.name.startswith('Mia')))",
  ].join("\n");
  put("runs/r-21/script.py", look);
  hand("r-21", "exec");
  assert.equal(await finished("r-21"), "done");
  const next = readFileSync(project("runs/r-21/stdout"), "utf8");
  assert.match(next, /RENDR_LIBS \[\('\/\/chars\/mia\.blend', False\)\]/, "the character stays a linked file, at its path beside the scene");
  assert.match(next, /RENDR_WOOD False \/\/tex\/wood\.png/, "the uploaded texture isn't packed into the scene");
  assert.match(next, /RENDR_OBJECTS \['MiaBody'\]/);

  // A new version of the character: the next step has it, without the scene changing.
  upload("chars/mia.blend", character(["MiaBody", "MiaHat"]).blend);
  put("runs/r-22/script.py", look);
  hand("r-22", "exec");
  assert.equal(await finished("r-22"), "done");
  assert.match(readFileSync(project("runs/r-22/stdout"), "utf8"), /RENDR_OBJECTS \['MiaBody', 'MiaHat'\]/);

  hand("r-23", "preview");
  assert.equal(await finished("r-23"), "done");
  assert.match(readFileSync(project("runs/r-23/stdout"), "utf8"), /rendr: the scene uses files that aren't on this machine, so they're missing from the render: \/\/tex\/ghost\.png/);

  // A script that saves over a project's file: the change is noted, and the next step has the uploaded copy again.
  put("runs/r-25/script.py", "import bpy\nopen(bpy.path.abspath('//tex/wood.png'), 'wb').write(b'painted')\n");
  hand("r-25", "exec");
  assert.equal(await finished("r-25"), "done");
  assert.match(readFileSync(project("runs/r-25/stdout"), "utf8"), /rendr: the script changed the project's files \/\/tex\/wood\.png on this machine/);
  put("runs/r-26/script.py", "import bpy\nprint('RENDR_WOOD_BYTES', open(bpy.path.abspath('//tex/wood.png'), 'rb').read() == open(bpy.path.abspath('//tex/wood.png'), 'rb').read() and open(bpy.path.abspath('//tex/wood.png'), 'rb').read()[:4])\n");
  hand("r-26", "exec");
  assert.equal(await finished("r-26"), "done");
  assert.match(readFileSync(project("runs/r-26/stdout"), "utf8"), /RENDR_WOOD_BYTES b'\\x89PNG'/);

  // A file taken out of the project goes from the machine; a file where others need a folder is skipped, not fatal.
  delete uploaded["tex/wood.png"];
  uploaded["clash"] = { size: 1, sha256: "x" };
  uploaded["clash/inside.png"] = { size: 1, sha256: "y" };
  put("files/clash/inside.png", "y");
  put("files.json", JSON.stringify({ files: uploaded }));
  put("runs/r-27/script.py", "import bpy, os\nprint('RENDR_GONE', os.path.exists(bpy.path.abspath('//tex/wood.png')), os.path.exists(bpy.path.abspath('//clash/inside.png')))\n");
  hand("r-27", "exec");
  assert.equal(await finished("r-27"), "done");
  const after = readFileSync(project("runs/r-27/stdout"), "utf8");
  assert.match(after, /RENDR_GONE False True/);
  assert.match(after, /rendr: skipped the project's file clash: files are in a folder of that name/);
  for (const path of ["clash", "clash/inside.png"]) delete uploaded[path];
  put("files.json", JSON.stringify({ files: uploaded }));

  // UDIM tiles a script downloads are packed in, though the project has files of its own.
  put(
    "runs/r-28/script.py",
    [
      "import bpy, os, tempfile",
      "folder = tempfile.mkdtemp()",
      "for number in (1001, 1002):",
      "    tile = bpy.data.images.new(f'tile{number}', 4, 4)",
      "    tile.filepath_raw = os.path.join(folder, f'skin.{number}.png')",
      "    tile.file_format = 'PNG'",
      "    tile.save()",
      "    bpy.data.images.remove(tile)",
      "skin = bpy.data.images.load(os.path.join(folder, 'skin.1001.png'))",
      "skin.source = 'TILED'",
      "skin.name = 'skin'",
      "skin.use_fake_user = True",
    ].join("\n"),
  );
  hand("r-28", "exec");
  assert.equal(await finished("r-28"), "done");
  put("runs/r-29/script.py", "import bpy\nprint('RENDR_TILES', len(bpy.data.images['skin'].packed_files))\n");
  hand("r-29", "exec");
  assert.equal(await finished("r-29"), "done");
  assert.match(readFileSync(project("runs/r-29/stdout"), "utf8"), /RENDR_TILES 2/);

  // A scene uploaded from the user's computer is a run with nothing for a machine to do.
  put("runs/r-24/run.json", JSON.stringify({ id: "r-24", projectId: "p-1", action: "init", from: "square.blend" }));
  put("project.json", JSON.stringify({ id: "p-1", latestRun: "r-24" }));
  await new Promise((resolve) => setTimeout(resolve, 3000));
  assert.equal(existsSync(project("runs/r-24/status")), false);
});

test("a scene in a folder of the project's files finds the files above it", { skip }, async () => {
  // The project started from shots/sh010.blend, which links ../assets/mia.blend.
  projectExtra = { sceneDir: "shots" };
  upload("assets/mia.blend", character(["MiaBody"]).blend);
  put(
    "runs/r-30/script.py",
    [
      "import bpy, os",
      "with bpy.data.libraries.load('//../assets/mia.blend', link=True, relative=True) as (source, linked):",
      "    linked.collections = ['Mia']",
      "bpy.context.scene.collection.children.link(linked.collections[0])",
      "print('RENDR_WHERE', os.path.basename(os.path.dirname(bpy.data.filepath)))",
    ].join("\n"),
  );
  hand("r-30", "exec");
  assert.equal(await finished("r-30"), "done");
  const said = readFileSync(project("runs/r-30/stdout"), "utf8");
  assert.match(said, /RENDR_WHERE shots/);
  assert.doesNotMatch(said, /aren't on this machine: [^\n]*assets\/mia/);

  put("runs/r-31/script.py", "import bpy\nprint('RENDR_LIBS', sorted(lib.filepath for lib in bpy.data.libraries))\n");
  hand("r-31", "exec");
  assert.equal(await finished("r-31"), "done");
  assert.match(readFileSync(project("runs/r-31/stdout"), "utf8"), /RENDR_LIBS \[[^\]]*'\/\/\.\.\/assets\/mia\.blend'/);
  projectExtra = {};
});

test("a machine that can't record how a run ended switches itself off, rather than leave the project waiting", { skip }, async () => {
  const other = startWorker("i-fail");
  refused.add("/project/runs/r-16/status");
  hand("r-16", "preview", {}, "i-fail");
  const code = await Promise.race([other.exited, new Promise((resolve) => setTimeout(() => resolve("still running"), 60_000))]);
  refused.clear();
  other.process.kill();
  assert.notEqual(code, "still running");
  assert.notEqual(code, 0);
  assert.match(other.errors(), /couldn't record how the run ended/);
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
