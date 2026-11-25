import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { findBlender, LocalBlenderScenes, type ExternalFile } from "@rendr/core";

import { planSceneFiles } from "../../src/project/scene-files.ts";
import { sceneReport } from "../cloud/fakes.ts";

/* Which files a scene started from uses, where each goes in the project, and which paths the uploaded copy changes. */

function folderWith(files: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rendr-scene-files-")));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function image(path: string, stored: string, more: Partial<ExternalFile> = {}): ExternalFile {
  return { kind: "image", name: path, path, exists: true, packed: false, packable: true, stored, usedBy: null, source: "FILE", ...more };
}

test("the project's files go up as high as the scene's paths do, and what's beyond goes under outside/", () => {
  // home is the folder the test makes: nothing can share a folder with the scene at or above it.
  const home = folderWith({
    "proj/shots/sh010.blend": "BLENDER",
    "proj/shots/tex/wood.png": "PNG",
    "proj/assets/mia.blend": "BLENDER",
    "proj/assets/textures/skin.png": "PNG",
    "proj/assets/sky.png": "PNG",
    "proj/shots/udim/skin.1001.png": "PNG",
    "proj/shots/udim/skin.1002.png": "PNG",
    "proj/shots/blendcache_sh010/cloth_000001_00.bphys": "CACHE",
    "proj/shots/scene.blend": "BLENDER",
    "downloads/hdri.exr": "EXR",
  });
  const proj = join(home, "proj");
  const scene = join(proj, "shots/sh010.blend");
  const report = sceneReport(scene, {
    externalFiles: [
      { kind: "library", name: "mia.blend", path: join(proj, "assets/mia.blend"), exists: true, packed: false, packable: true, stored: "//../assets/mia.blend", usedBy: null, indirect: false },
      image(join(proj, "shots/tex/wood.png"), "//tex/wood.png"),
      image(join(proj, "assets/sky.png"), join(proj, "assets/sky.png")),
      image(join(home, "downloads/hdri.exr"), join(home, "downloads/hdri.exr")),
      image(join(proj, "assets/textures/skin.png"), "//textures/skin.png", { usedBy: join(proj, "assets/mia.blend") }),
      image(join(proj, "shots/udim/skin.<UDIM>.png"), "//udim/skin.<UDIM>.png", { source: "TILED" }),
      image(join(proj, "shots/scene.blend"), "//scene.blend", { kind: "sound" }),
      image(join(proj, "shots/ghost.png"), "//ghost.png", { exists: false }),
      image(join(home, "elsewhere/coat.png"), "/Users/someone/coat.png", { usedBy: join(proj, "assets/mia.blend") }),
    ],
    simulations: [
      { kind: "point_cache", owner: "Cloth / Cloth", baked: true, onDisk: true, path: join(proj, "shots/blendcache_sh010"), exists: true, stored: "//blendcache_sh010" },
    ],
  });
  writeFileSync(join(home, "coat.png"), "PNG");
  report.externalFiles[8]!.path = join(home, "coat.png");

  const plan = planSceneFiles(report, home);
  assert.equal(plan.sceneDir, "shots");
  const hdri = plan.files.find((file) => file.path.endsWith("/hdri.exr"))!.path;
  const moved = plan.files.find((file) => file.path.endsWith("/scene.blend"))!.path;
  assert.match(hdri, /^outside\/[0-9a-f]{8}\/hdri\.exr$/);
  assert.match(moved, /^outside\/[0-9a-f]{8}\/scene\.blend$/, "nothing can be where each step keeps the scene");
  assert.deepEqual(
    plan.files.map((file) => file.path),
    [
      "assets/mia.blend",
      "assets/sky.png",
      "assets/textures/skin.png",
      hdri,
      moved,
      "shots/blendcache_scene/cloth_000001_00.bphys",
      "shots/tex/wood.png",
      "shots/udim/skin.1001.png",
      "shots/udim/skin.1002.png",
    ].sort((a, b) => a.localeCompare(b)),
  );
  assert.deepEqual(plan.relink, {
    [join(proj, "assets/sky.png")]: "//../assets/sky.png",
    [join(home, "downloads/hdri.exr")]: `//../${hdri}`,
    [join(proj, "shots/scene.blend")]: `//../${moved}`,
  });
  assert.equal(plan.notes.length, 2);
  assert.ok(plan.notes.some((note) => /mia\.blend uses \/Users\/someone\/coat\.png by its full path, which the cloud machine can't follow/.test(note)), plan.notes.join("\n"));
  assert.ok(plan.notes.some((note) => /aren't on this computer, so the project doesn't have them: \/\/ghost\.png/.test(note)), plan.notes.join("\n"));
});

test("a scene whose files are all in its folder is the top of the project's files", () => {
  const root = folderWith({ "shot.blend": "BLENDER", "tex/wood.png": "PNG" });
  const plan = planSceneFiles(sceneReport(join(root, "shot.blend"), { externalFiles: [image(join(root, "tex/wood.png"), "//tex/wood.png")] }), "/nowhere");
  assert.deepEqual([plan.sceneDir, plan.files.map((file) => file.path), plan.relink, plan.notes], ["", ["tex/wood.png"], {}, []]);
});

const skip = (() => {
  try {
    execFileSync(findBlender(), ["--version"], { stdio: "ignore" });
    return false;
  } catch {
    return "Blender isn't installed";
  }
})();

test("this computer's Blender finds what a scene links, through other .blend files too, and the copy points at moved files", { skip }, async () => {
  const root = folderWith({});
  const make = [
    "import bpy, os, sys",
    "root = sys.argv[-1]",
    "os.makedirs(root + '/proj/assets', exist_ok=True)",
    "os.makedirs(root + '/proj/shots', exist_ok=True)",
    "bpy.ops.wm.read_factory_settings(use_empty=True)",
    "bpy.context.scene.collection.objects.link(bpy.data.objects.new('Hat', bpy.data.meshes.new('hat')))",
    "bpy.ops.wm.save_as_mainfile(filepath=root + '/proj/assets/hat.blend')",
    "bpy.ops.wm.read_factory_settings(use_empty=True)",
    "bpy.ops.wm.save_as_mainfile(filepath=root + '/proj/assets/mia.blend')",
    "with bpy.data.libraries.load('//hat.blend', link=True, relative=True) as (source, linked):",
    "    linked.objects = ['Hat']",
    "mia = bpy.data.collections.new('Mia')",
    "bpy.context.scene.collection.children.link(mia)",
    "mia.objects.link(linked.objects[0])",
    "bpy.ops.wm.save_as_mainfile(filepath=root + '/proj/assets/mia.blend')",
    "sky = bpy.data.images.new('sky', 4, 4)",
    "sky.filepath_raw = root + '/proj/assets/sky.png'",
    "sky.file_format = 'PNG'",
    "sky.save()",
    "bpy.ops.wm.read_factory_settings(use_empty=True)",
    "bpy.ops.wm.save_as_mainfile(filepath=root + '/proj/shots/sh010.blend')",
    "with bpy.data.libraries.load('//../assets/mia.blend', link=True, relative=True) as (source, linked):",
    "    linked.collections = ['Mia']",
    "bpy.context.scene.collection.children.link(linked.collections[0])",
    "bpy.data.images.load(root + '/proj/assets/sky.png').use_fake_user = True",
    "bpy.ops.wm.save_as_mainfile(filepath=root + '/proj/shots/sh010.blend', relative_remap=False)",
  ].join("\n");
  execFileSync(findBlender(), ["-b", "--factory-startup", "--python-expr", make, "--", root], { stdio: "ignore" });

  const scenes = new LocalBlenderScenes();
  const scene = join(root, "proj/shots/sh010.blend");
  const report = await scenes.inspect(scene);
  const libraries = Object.fromEntries(report.externalFiles.filter((file) => file.kind === "library").map((file) => [file.stored, file.indirect]));
  assert.deepEqual(libraries, { "//../assets/mia.blend": false, "//../assets/hat.blend": true }, "hat.blend comes through mia.blend");

  const plan = planSceneFiles(report, "/nowhere");
  assert.equal(plan.sceneDir, "shots");
  assert.deepEqual(plan.files.map((file) => file.path), ["assets/hat.blend", "assets/mia.blend", "assets/sky.png"]);
  assert.deepEqual(plan.relink, { [join(root, "proj/assets/sky.png")]: "//../assets/sky.png" });
  assert.deepEqual(plan.notes, []);

  // The copy keeps its paths relative to the original's folder, which is where the machine puts it.
  const copy = join(root, "proj/shots/upload.blend");
  await scenes.relink(scene, copy, plan.relink);
  const stored = (await scenes.inspect(copy)).externalFiles.map((file) => file.stored).sort();
  assert.deepEqual(stored, ["//../assets/hat.blend", "//../assets/mia.blend", "//../assets/sky.png"]);
});
