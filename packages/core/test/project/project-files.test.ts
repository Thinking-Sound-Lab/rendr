import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import {
  CloudError,
  IMAGE_VERSION,
  CloudProjects,
  formatProjectFiles,
  formatProjectPlan,
  formatProjectRun,
  formatProjectStart,
  formatProjectUpload,
  type GpuImage,
} from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeJobMachines, FakeNetwork, FakeScenes, FakeStorage, sceneReport } from "../cloud/fakes.ts";

/* Files from the user's computer: a project started from a .blend and the files it uses, and files uploaded later. */

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready", version: IMAGE_VERSION };

function world() {
  const clock = new FakeClock();
  const machines = new FakeJobMachines();
  const images = new FakeImages();
  images.images = [READY];
  const network = new FakeNetwork();
  network.firewall = "sg-1";
  const storage = new FakeStorage();
  const alarm = new FakeAlarm();
  const scenes = new FakeScenes();
  const localDir = mkdtempSync(join(tmpdir(), "rendr-local-"));
  const projects = new CloudProjects(
    { machines, images, network, storage, alarm, scenes },
    { machineType: "g7e.2xlarge", idleStopMinutes: 15, maxRunHours: 6, blenderVersion: "5.2.2", localDir, pollMs: 1000, cancelWaitMs: 4000, clock },
  );
  return { clock, machines, images, network, storage, alarm, scenes, localDir, projects };
}
type World = ReturnType<typeof world>;

/** A folder on this computer with these files in it, by its real path (rendr reads scenes by theirs). */
function folderWith(files: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rendr-files-")));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function listed(w: World, projectId: string): Record<string, { size: number; sha256: string }> {
  return JSON.parse(w.storage.files.get(`projects/${projectId}/files.json`)?.toString() ?? '{"files":{}}').files;
}

function project(w: World, projectId: string) {
  return JSON.parse(w.storage.files.get(`projects/${projectId}/project.json`)!.toString());
}

function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** A project whose init has saved its scene. Its GPU machine is still on. */
async function readyProject(w: World): Promise<string> {
  const { projectId, runId } = await w.projects.init();
  await w.storage.write(`projects/${projectId}/scene.blend`, "BLENDER");
  await w.storage.write(`projects/${projectId}/runs/${runId}/status`, "done");
  return projectId;
}

/**
 * Storage whose uploads of the keys `slow` picks never finish on their own, like a big file on a slow connection: the
 * clock moves on while they go, past any deadline, once the quick ones going alongside have had time to finish.
 */
function slowUploads(w: World, slow: (key: string) => boolean): () => void {
  const upload = FakeStorage.prototype.upload.bind(w.storage);
  w.storage.upload = (key, file, options = {}) => {
    if (!slow(key)) return upload(key, file, options);
    return new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(options.signal!.reason));
      setTimeout(() => (w.clock.time += 10 * 60_000), 100);
    });
  };
  return () => (w.storage.upload = upload);
}

/** shots/square.blend in a project folder, linking ../assets/mia.blend, with a texture beside it. */
function shotFolder(w: World, extra: Record<string, string> = {}) {
  const root = folderWith({
    "shots/square.blend": "BLENDER-v502-square",
    "shots/tex/wood.png": "PNG-wood",
    "assets/mia.blend": "BLENDER-mia",
    "assets/sky.png": "PNG-sky",
    ...extra,
  });
  const scene = join(root, "shots/square.blend");
  w.scenes.reports.set(
    scene,
    sceneReport(scene, {
      externalFiles: [
        { kind: "library", name: "mia.blend", path: join(root, "assets/mia.blend"), exists: true, packed: false, packable: true, stored: "//../assets/mia.blend", usedBy: null, indirect: false },
        { kind: "image", name: "wood", path: join(root, "shots/tex/wood.png"), exists: true, packed: false, packable: true, stored: "//tex/wood.png", usedBy: null, source: "FILE" },
        { kind: "image", name: "sky", path: join(root, "assets/sky.png"), exists: true, packed: false, packable: true, stored: join(root, "assets/sky.png"), usedBy: null, source: "FILE" },
        { kind: "image", name: "ghost", path: join(root, "shots/ghost.png"), exists: false, packed: false, packable: true, stored: "//ghost.png", usedBy: null, source: "FILE" },
      ],
    }),
  );
  return { root, scene };
}

test("a folder goes up at its paths beside the scene, and the project lists each file with its SHA-256", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({
    "chars/mia.blend": "BLENDER-mia",
    "chars/victor.blend": "BLENDER-victor",
    "chars/victor.blend1": "an old save",
    "tex/wood.png": "PNG",
    ".DS_Store": "finder",
    "scene.blend": "BLENDER-a scene called scene",
  });
  const progress: string[] = [];
  const upload = await w.projects.upload(projectId, root, { onProgress: (message) => progress.push(message) });

  assert.deepEqual(upload.sent, ["chars/mia.blend", "chars/victor.blend", "tex/wood.png"]);
  assert.deepEqual(
    upload.left.map((one) => [one.path, one.why]),
    [
      [".DS_Store", "hidden"],
      ["chars/victor.blend1", "a Blender backup"],
      ["scene.blend", "the name each step gives the project's scene"],
    ],
  );
  assert.equal(w.storage.files.get(`projects/${projectId}/files/chars/mia.blend`)?.toString(), "BLENDER-mia");
  assert.deepEqual(listed(w, projectId)["chars/mia.blend"], { size: 11, sha256: sha("BLENDER-mia") });
  assert.equal(w.machines.launched.length, 1, "uploading starts no machine");
  assert.match(progress.join("\n"), /Uploading chars\/mia\.blend/);
  assert.match(formatProjectUpload(upload), /Uploaded 3 files .* to project p-\S+: chars\/mia\.blend, chars\/victor\.blend, tex\/wood\.png\./);
  assert.match(formatProjectUpload(upload), /Left out: \.DS_Store \(hidden\); chars\/victor\.blend1 \(a Blender backup\)/);
  assert.match(formatProjectUpload(upload), /like \/\/chars\/mia\.blend/);
});

test("files the project already has aren't sent again, and a file unchanged on this computer isn't even read again", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "chars/mia.blend": "BLENDER-mia", "tex/wood.png": "PNG" });
  const mia = join(root, "chars/mia.blend");
  const then = new Date("2026-11-01T10:00:00Z");
  utimesSync(mia, then, then);
  await w.projects.upload(projectId, root);
  let uploads = 0;
  const upload = w.storage.upload.bind(w.storage);
  w.storage.upload = async (key, file, options) => {
    uploads++;
    return upload(key, file, options);
  };

  const again = await w.projects.upload(projectId, root);
  assert.deepEqual([again.sent, again.unchanged, uploads], [[], ["chars/mia.blend", "tex/wood.png"], 0]);
  assert.match(formatProjectUpload(again), /2 files the project already had, unchanged, weren't sent again/);

  // Same size and time: the hash rendr kept for it stands, so it isn't read (or sent).
  writeFileSync(mia, "BLENDER-MIA");
  utimesSync(mia, then, then);
  assert.deepEqual((await w.projects.upload(projectId, root)).unchanged, ["chars/mia.blend", "tex/wood.png"]);

  writeFileSync(mia, "BLENDER-mia-2");
  const changed = await w.projects.upload(projectId, root);
  assert.deepEqual([changed.sent, uploads], [["chars/mia.blend"], 1]);
  assert.equal(listed(w, projectId)["chars/mia.blend"]?.sha256, sha("BLENDER-mia-2"));
  assert.equal(listed(w, projectId)["tex/wood.png"]?.sha256, sha("PNG"), "the rest of the list stays");
});

test("one file goes up at its name, or in --to, which can't leave the project's files", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "dog.blend": "BLENDER-dog", "scene.blend": "BLENDER" });

  assert.deepEqual((await w.projects.upload(projectId, join(root, "dog.blend"))).sent, ["dog.blend"]);
  assert.deepEqual((await w.projects.upload(projectId, join(root, "dog.blend"), { into: "assets/animals/" })).sent, ["assets/animals/dog.blend"]);
  await assert.rejects(w.projects.upload(projectId, join(root, "scene.blend")), (error: CloudError) => error.code === "invalid" && /each step keeps the project's scene there/.test(error.message));
  await assert.rejects(w.projects.upload(projectId, join(root, "dog.blend"), { into: "scene.blend/x" }), (error: CloudError) => error.code === "invalid");
  await assert.rejects(w.projects.upload(projectId, root, { into: "../outside" }), (error: CloudError) => error.code === "invalid" && /isn't a folder in the project's files/.test(error.message));
  await assert.rejects(w.projects.upload(projectId, join(root, "nothing-here")), (error: CloudError) => error.code === "invalid" && /no file or folder/.test(error.message));
  await assert.rejects(w.projects.upload("p-20261118-100000-ffff", root), (error: CloudError) => error.code === "no-such-project");
  assert.deepEqual(Object.keys(listed(w, projectId)).sort(), ["assets/animals/dog.blend", "dog.blend"]);
});

test("an upload stops at its deadline, counted from the call, says what's left, and the same call again sends only that", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "props/crate.blend": "BLENDER-crate", "sets/square.blend": "BLENDER-square" });
  const fast = slowUploads(w, (key) => key.endsWith("square.blend"));

  const first = await w.projects.upload(projectId, root, { waitMs: 60_000 });
  assert.deepEqual([first.sent, first.pending], [["props/crate.blend"], ["sets/square.blend"]]);
  assert.deepEqual(Object.keys(listed(w, projectId)), ["props/crate.blend"], "only what went up is listed for the machine");
  assert.match(formatProjectUpload(first), /1 file .* didn't go up before this command's time ran out: sets\/square\.blend\. Run the same command again/);

  fast();
  const second = await w.projects.upload(projectId, root, { waitMs: 60_000 });
  assert.deepEqual([second.sent, second.unchanged, second.pending], [["sets/square.blend"], ["props/crate.blend"], []]);
  assert.match(formatProjectUpload(second), /1 file the project already had, unchanged, wasn't sent again: props\/crate\.blend/);
});

test("a file that fails to go up stops the upload and says the others are kept", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "a.png": "A", "b.png": "B", "c.png": "C", "d.png": "D", "e.png": "E" });
  // Files go up FILES_AT_ONCE at a time and a failure cancels the ones still going, so e.png fails only once the
  // other four are sent: otherwise which of them are kept depends on how fast each one's hash is read.
  const upload = w.storage.upload.bind(w.storage);
  let othersSent!: () => void;
  const allOthersSent = new Promise<void>((resolve) => (othersSent = resolve));
  let sent = 0;
  w.storage.upload = async (key, file, options) => {
    if (key.endsWith("e.png")) {
      await allOthersSent;
      throw new CloudError("permission", "AWS refused to upload to S3.");
    }
    await upload(key, file, options);
    if (++sent === 4) othersSent();
  };
  await assert.rejects(
    w.projects.upload(projectId, root),
    (error: CloudError) => error.code === "permission" && /AWS refused/.test(error.message) && /files sent before it are kept/.test(error.message),
  );
  assert.deepEqual(Object.keys(listed(w, projectId)).sort(), ["a.png", "b.png", "c.png", "d.png"]);
});

test("a file and a folder can't share a path, and files taken out of the project are deleted", async () => {
  const w = world();
  const projectId = await readyProject(w);
  await w.projects.upload(projectId, join(folderWith({ tex: "a file called tex" }), "tex"));
  await assert.rejects(
    w.projects.upload(projectId, folderWith({ "tex/wood.png": "PNG" })),
    (error: CloudError) => error.code === "invalid" && /a file and a folder at the same path: tex and tex\/wood\.png/.test(error.message) && /--remove/.test(error.message),
  );

  await w.projects.upload(projectId, folderWith({ "chars/mia.blend": "M", "chars/victor.blend": "V" }));
  assert.match(formatProjectFiles(await w.projects.files(projectId)), /has 3 files .*, beside the scene:\n {2}chars\/mia\.blend/);

  const removed = await w.projects.removeFiles(projectId, ["tex", "chars/"]);
  assert.deepEqual(removed.removed, ["chars/mia.blend", "chars/victor.blend", "tex"]);
  assert.deepEqual(listed(w, projectId), {});
  assert.equal([...w.storage.files.keys()].some((key) => key.includes("/files/")), false, "their copies in storage are gone too");
  assert.deepEqual((await w.projects.upload(projectId, folderWith({ "tex/wood.png": "PNG" }))).sent, ["tex/wood.png"]);
  await assert.rejects(w.projects.removeFiles(projectId, ["nothing"]), (error: CloudError) => error.code === "invalid" && /has no files at nothing/.test(error.message));
});

test("a project started from a .blend uploads it and every file it uses, from where they are, and starts no machine", async () => {
  const w = world();
  const { root, scene } = shotFolder(w);

  const plan = w.projects.plan("init", undefined, scene);
  assert.match(formatProjectPlan(plan), /reads square\.blend .* with this computer's Blender \(headless, with its scripts off\) to find every file it uses/);
  assert.match(formatProjectPlan(plan), /No GPU machine starts/);
  assert.equal(w.storage.files.size, 0, "a plan touches nothing");

  const start = await w.projects.initFrom(scene, { name: "Square" });
  assert.equal(start.done, true);
  assert.equal(w.machines.launched.length, 0);
  const record = project(w, start.projectId);
  assert.equal(record.sceneDir, "shots", "the scene's folder, since it uses ../assets");
  assert.deepEqual(record.from, { name: "square.blend", sha256: sha("BLENDER-v502-square") });
  assert.deepEqual(Object.keys(listed(w, start.projectId)).sort(), ["assets/mia.blend", "assets/sky.png", "shots/tex/wood.png"]);

  // The scene's full path to the sky becomes a relative one in the copy that's uploaded; its relative paths stay.
  assert.deepEqual(w.scenes.relinked.map((one) => one.paths), [{ [join(root, "assets/sky.png")]: "//../assets/sky.png" }]);
  assert.match(w.storage.files.get(`projects/${start.projectId}/scene.blend`)!.toString(), /^BLENDER-v502-square\nrelinked/);
  assert.equal(existsSync(join(w.localDir, start.projectId, "scene-upload.blend")), false, "the copy is gone once it's up");

  const ready = await w.projects.follow(start.projectId);
  assert.deepEqual([ready.done, ready.ok, ready.sceneReady, ready.from], [true, true, true, "square.blend"]);
  assert.match(formatProjectRun(ready), /is ready: its scene is square\.blend, uploaded from this computer with the files it uses\. No GPU machine is on/);
  assert.match(formatProjectRun(ready), /rendr: The scene uses files that aren't on this computer, so the project doesn't have them: \/\/ghost\.png/);

  // Uploading the scene's folder later leaves the scene out, and sends nothing the project has.
  const again = await w.projects.upload(start.projectId, join(root, "shots"));
  assert.deepEqual(again.sent, []);
  assert.deepEqual(again.unchanged, ["shots/tex/wood.png"]);
  assert.deepEqual(again.left, [{ path: "shots/square.blend", why: "the project's scene, square.blend" }]);

  // Its first step starts the project's machine, on the uploaded scene.
  const exec = await w.projects.exec(start.projectId, "import bpy\n");
  assert.equal(w.machines.launched.length, 1);
  assert.equal(JSON.parse(w.storage.files.get(`projects/${start.projectId}/runs/${exec.runId}/run.json`)!.toString()).machineId, "i-job-1");
});

test("a scene saved by a newer Blender than the cloud's is refused before anything is made", async () => {
  const w = world();
  const { scene } = shotFolder(w);
  w.scenes.reports.set(scene, sceneReport(scene, { savedWithVersion: "5.3" }));
  await assert.rejects(
    w.projects.initFrom(scene),
    (error: CloudError) => error.code === "invalid" && /saved with Blender 5\.3, newer than the cloud's 5\.2\.2/.test(error.message) && /Save it from Blender 5\.2/.test(error.message),
  );
  assert.equal(w.storage.files.size, 0);
});

test("while a scene uploads its run holds the project, and a stopped upload carries on without reading the scene again", async () => {
  const w = world();
  const { scene } = shotFolder(w);
  const fast = slowUploads(w, (key) => key.endsWith("/scene.blend"));

  // The call's deadline passes while the scene is going up: its files are up, the scene isn't.
  const stopped = await w.projects.initFrom(scene, { waitMs: 60_000 });
  assert.equal(stopped.done, false);
  assert.equal(stopped.files.sent.length, 3);
  assert.match(formatProjectStart(stopped), new RegExp(`Run \`rendr project init ${stopped.projectId} --from ".*square\\.blend" --yes\` to carry on: it doesn't read the scene again`));
  const halted = await w.projects.follow(stopped.projectId);
  assert.equal(halted.ok, false);
  assert.match(halted.failure ?? "", /its upload stopped before it finished/);

  fast();
  const done = await w.projects.initFrom(scene, { projectId: stopped.projectId });
  assert.equal(done.done, true);
  assert.deepEqual([done.files.sent, done.files.unchanged.length], [[], 3], "what went up isn't sent again");
  assert.equal(w.scenes.inspected.length, 1, "the scene was read once");
  assert.equal((await w.projects.follow(stopped.projectId)).ok, true);
  await assert.rejects(w.projects.initFrom(scene, { projectId: stopped.projectId }), (error: CloudError) => error.code === "invalid" && /already has a scene/.test(error.message));
});

test("no step starts on a project while its scene is uploading, and an upload that never said it stopped is over after a while", async () => {
  const w = world();
  const { scene } = shotFolder(w);
  const projectId = await (async () => {
    // Uploads that hang, as if the command were still sending: its run is what the project is doing.
    w.storage.upload = () => new Promise(() => {});
    void w.projects.initFrom(scene);
    // Once the project names the upload's run, it holds the project.
    for (let tries = 0; tries < 100; tries++) {
      const key = [...w.storage.files.keys()].find((one) => one.endsWith("/project.json"));
      if (key && JSON.parse(w.storage.files.get(key)!.toString()).latestRun) return key.split("/")[1]!;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("the upload never started");
  })();

  const going = await w.projects.follow(projectId);
  assert.equal(going.done, false);
  assert.match(formatProjectRun(going), /is still uploading square\.blend from this computer/);
  await assert.rejects(w.projects.init(undefined, () => {}, projectId), (error: CloudError) => error.code === "busy");
  await assert.rejects(w.projects.initFrom(scene, { projectId }), (error: CloudError) => error.code === "busy");

  w.clock.time += 10 * 60_000;
  const stale = await w.projects.follow(projectId);
  assert.deepEqual([stale.done, stale.ok], [true, false]);
  assert.match(stale.failure ?? "", /its upload from this computer stopped before it finished/);
});

test("only a .blend can start a project, and a project whose init failed can start from one", async () => {
  const w = world();
  const root = folderWith({ "notes.txt": "not a scene", "square.blend": "BLENDER-square" });
  await assert.rejects(w.projects.initFrom(join(root, "notes.txt")), (error: CloudError) => error.code === "invalid" && /isn't a \.blend file/.test(error.message));
  await assert.rejects(w.projects.initFrom(root), (error: CloudError) => error.code === "invalid" && /isn't a file/.test(error.message));
  await assert.rejects(w.projects.initFrom(join(root, "gone.blend")), (error: CloudError) => error.code === "invalid" && /There's no file at/.test(error.message));
  assert.equal(w.storage.files.size, 0, "nothing is recorded for a file that isn't a scene");

  const { projectId, runId } = await w.projects.init();
  await w.storage.write(`projects/${projectId}/runs/${runId}/status`, "failed Blender stopped with code 1 during init");
  const start = await w.projects.initFrom(join(root, "square.blend"), { projectId, machine: "g6e.xlarge" });
  assert.equal(start.projectId, projectId);
  const record = project(w, projectId);
  assert.deepEqual([record.latestRun, record.machineType, record.sceneDir], [start.runId, "g6e.xlarge", undefined], "the project keeps the machine named for its next steps");
  assert.equal(readFileSync(join(root, "square.blend"), "utf8"), "BLENDER-square", "the user's file isn't changed");
});
