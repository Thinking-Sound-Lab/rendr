import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { CloudError, CloudProjects, formatProjectPlan, formatProjectRun, formatProjectStart, formatProjectUpload, type GpuImage } from "@rendr/core";

import { FakeAlarm, FakeClock, FakeImages, FakeJobMachines, FakeNetwork, FakeStorage } from "../cloud/fakes.ts";

/* Files from the user's computer: a project started from a .blend, and the files its scene uses beside it. */

const READY: GpuImage = { id: "ami-gpu", name: "rendr-gpu", state: "ready" };

function world() {
  const clock = new FakeClock();
  const machines = new FakeJobMachines();
  const images = new FakeImages();
  images.images = [READY];
  const network = new FakeNetwork();
  network.firewall = "sg-1";
  const storage = new FakeStorage();
  const alarm = new FakeAlarm();
  const projects = new CloudProjects(
    { machines, images, network, storage, alarm },
    { machineType: "g7e.2xlarge", idleStopMinutes: 15, maxRunHours: 6, pollMs: 1000, cancelWaitMs: 4000, clock },
  );
  return { clock, machines, images, network, storage, alarm, projects };
}
type World = ReturnType<typeof world>;

/** A folder on this computer with these files in it. */
function folderWith(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "rendr-files-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function listed(w: World, projectId: string): Record<string, { size: number; sha256: string }> {
  return JSON.parse(w.storage.files.get(`projects/${projectId}/files.json`)?.toString() ?? '{"files":{}}').files;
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

/** Storage whose uploads never finish on their own, like a big file on a slow connection, for the keys `slow` picks. */
function slowUploads(w: World, slow: (key: string) => boolean): void {
  const upload = w.storage.upload.bind(w.storage);
  w.storage.upload = (key, file, options = {}) => {
    if (!slow(key)) return upload(key, file, options);
    return new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
  };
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
    ".git/config": "git",
  });
  const progress: string[] = [];
  const upload = await w.projects.upload(projectId, root, { onProgress: (message) => progress.push(message) });

  assert.deepEqual(upload.sent, ["chars/mia.blend", "chars/victor.blend", "tex/wood.png"]);
  assert.deepEqual(upload.left.sort(), [".DS_Store", ".git", "chars/victor.blend1"]);
  assert.equal(w.storage.files.get(`projects/${projectId}/files/chars/mia.blend`)?.toString(), "BLENDER-mia");
  assert.deepEqual(listed(w, projectId)["chars/mia.blend"], { size: 11, sha256: sha("BLENDER-mia") });
  assert.equal(w.machines.launched.length, 1, "uploading starts no machine");
  assert.match(progress.join("\n"), /Uploading chars\/mia\.blend/);
  assert.match(formatProjectUpload(upload), /Uploaded 3 files .* to project p-\S+: chars\/mia\.blend, chars\/victor\.blend, tex\/wood\.png\./);
  assert.match(formatProjectUpload(upload), /link or append them from \/\/<path>/);
});

test("files the project already has, unchanged, aren't sent again; a changed one is", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "chars/mia.blend": "BLENDER-mia", "tex/wood.png": "PNG" });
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

  writeFileSync(join(root, "chars/mia.blend"), "BLENDER-mia-2");
  const changed = await w.projects.upload(projectId, root);
  assert.deepEqual([changed.sent, uploads], [["chars/mia.blend"], 1]);
  assert.equal(listed(w, projectId)["chars/mia.blend"]?.sha256, sha("BLENDER-mia-2"));
  assert.equal(listed(w, projectId)["tex/wood.png"]?.sha256, sha("PNG"), "the rest of the list stays");
});

test("one file goes up at its name, or under --to, and the scene's own names are refused", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "dog.blend": "BLENDER-dog", "scene.blend": "BLENDER" });

  assert.deepEqual((await w.projects.upload(projectId, join(root, "dog.blend"))).sent, ["dog.blend"]);
  assert.deepEqual((await w.projects.upload(projectId, join(root, "dog.blend"), { into: "assets/animals/" })).sent, ["assets/animals/dog.blend"]);
  await assert.rejects(w.projects.upload(projectId, join(root, "scene.blend")), (error: CloudError) => error.code === "invalid" && /project's scene has that name/.test(error.message));
  await assert.rejects(w.projects.upload(projectId, root, { into: "../outside" }), (error: CloudError) => error.code === "invalid" && /isn't a folder in the project/.test(error.message));
  await assert.rejects(w.projects.upload(projectId, join(root, "nothing-here")), (error: CloudError) => error.code === "invalid" && /no file or folder/.test(error.message));
  await assert.rejects(w.projects.upload("p-20261118-100000-ffff", root), (error: CloudError) => error.code === "no-such-project");
  assert.deepEqual(Object.keys(listed(w, projectId)).sort(), ["assets/animals/dog.blend", "dog.blend"]);
});

test("an upload still going when its time runs out says what's left, and the same call again sends only that", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "props/crate.blend": "BLENDER-crate", "sets/square.blend": "BLENDER-square" });
  slowUploads(w, (key) => key.endsWith("square.blend"));

  const first = await w.projects.upload(projectId, root, { waitMs: 50 });
  assert.deepEqual([first.sent, first.pending], [["props/crate.blend"], ["sets/square.blend"]]);
  assert.deepEqual(Object.keys(listed(w, projectId)), ["props/crate.blend"], "only what went up is listed for the machine");
  assert.match(formatProjectUpload(first), /1 file .* didn't go up before this command's time ran out: sets\/square\.blend\. Run the same command again/);

  w.storage.upload = FakeStorage.prototype.upload.bind(w.storage);
  const second = await w.projects.upload(projectId, root);
  assert.deepEqual([second.sent, second.unchanged, second.pending], [["sets/square.blend"], ["props/crate.blend"], []]);
});

test("a file that fails to go up stops the upload and says the others are kept", async () => {
  const w = world();
  const projectId = await readyProject(w);
  const root = folderWith({ "a.png": "A", "b.png": "B", "c.png": "C", "d.png": "D", "e.png": "E" });
  const upload = w.storage.upload.bind(w.storage);
  w.storage.upload = async (key, file, options) => {
    if (key.endsWith("e.png")) throw new CloudError("permission", "AWS refused to upload to S3.");
    return upload(key, file, options);
  };
  await assert.rejects(
    w.projects.upload(projectId, root),
    (error: CloudError) => error.code === "permission" && /AWS refused/.test(error.message) && /files sent before it are kept/.test(error.message),
  );
  assert.deepEqual(Object.keys(listed(w, projectId)).sort(), ["a.png", "b.png", "c.png", "d.png"]);
});

test("a project started from a .blend uploads it as the scene and starts no machine", async () => {
  const w = world();
  const shot = join(folderWith({ "square.blend": "BLENDER-v502-square" }), "square.blend");

  const plan = w.projects.plan("init", undefined, shot);
  assert.match(formatProjectPlan(plan), /uploads square\.blend \(0\.0 MB\) from this computer as the project's one \.blend/);
  assert.match(formatProjectPlan(plan), /No GPU machine starts/);
  assert.equal(w.storage.files.size, 0, "a plan touches nothing");

  const start = await w.projects.initFrom(shot, { name: "Square" });
  assert.ok(start.runId);
  assert.equal(w.machines.launched.length, 0);
  assert.equal(w.storage.files.get(`projects/${start.projectId}/scene.blend`)?.toString(), "BLENDER-v502-square");
  const run = JSON.parse(w.storage.files.get(`projects/${start.projectId}/runs/${start.runId}/run.json`)!.toString());
  assert.deepEqual([run.action, run.from, run.machineId], ["init", "square.blend", undefined]);

  const ready = await w.projects.follow(start.projectId);
  assert.deepEqual([ready.done, ready.ok, ready.sceneReady, ready.from], [true, true, true, "square.blend"]);
  assert.match(formatProjectRun(ready), /is ready: its scene is square\.blend, uploaded from this computer\. No GPU machine is on/);
  assert.match(formatProjectRun(ready), /rendr project upload p-\S+ <the scene's folder>/);

  // Its first step starts the project's machine, on the uploaded scene.
  const exec = await w.projects.exec(start.projectId, "import bpy\n");
  assert.equal(w.machines.launched.length, 1);
  assert.equal(JSON.parse(w.storage.files.get(`projects/${start.projectId}/runs/${exec.runId}/run.json`)!.toString()).machineId, "i-job-1");
  await assert.rejects(w.projects.initFrom(shot, { projectId: start.projectId }), (error: CloudError) => error.code === "busy");
});

test("a scene whose upload runs out of time is carried on by the same call with the project", async () => {
  const w = world();
  const shot = join(folderWith({ "square.blend": "BLENDER-square" }), "square.blend");
  slowUploads(w, (key) => key.endsWith("scene.blend"));

  const stopped = await w.projects.initFrom(shot, { waitMs: 50 });
  assert.equal(stopped.runId, undefined);
  assert.match(formatProjectStart(stopped), new RegExp(`Run \`rendr project init ${stopped.projectId} --from ".*square\\.blend" --yes\` to carry on`));
  await assert.rejects(w.projects.exec(stopped.projectId, "import bpy\n"), (error: CloudError) => error.code === "scene-not-ready" && /--from <file\.blend>/.test(error.message));
  await assert.rejects(w.projects.follow(stopped.projectId), (error: CloudError) => /has no runs yet, and no scene/.test(error.message));

  w.storage.upload = FakeStorage.prototype.upload.bind(w.storage);
  const done = await w.projects.initFrom(shot, { projectId: stopped.projectId });
  assert.ok(done.runId);
  assert.equal((await w.projects.follow(stopped.projectId)).ok, true);
  await assert.rejects(w.projects.initFrom(shot, { projectId: stopped.projectId }), (error: CloudError) => error.code === "invalid" && /already has a scene/.test(error.message));
});

test("only a .blend can start a project, and a project whose init failed can start from one", async () => {
  const w = world();
  const root = folderWith({ "notes.txt": "not a scene", "square.blend": "BLENDER-square" });
  await assert.rejects(w.projects.initFrom(join(root, "notes.txt")), (error: CloudError) => error.code === "invalid" && /isn't a \.blend file/.test(error.message));
  await assert.rejects(w.projects.initFrom(root), (error: CloudError) => error.code === "invalid" && /isn't a file/.test(error.message));
  assert.equal(w.storage.files.size, 0, "nothing is recorded for a file that isn't a scene");

  const { projectId, runId } = await w.projects.init();
  await w.storage.write(`projects/${projectId}/runs/${runId}/status`, "failed Blender stopped with code 1 during init");
  const start = await w.projects.initFrom(join(root, "square.blend"), { projectId, machine: "g6e.xlarge" });
  assert.equal(start.projectId, projectId);
  const project = JSON.parse(w.storage.files.get(`projects/${projectId}/project.json`)!.toString());
  assert.deepEqual([project.latestRun, project.machineType], [start.runId, "g6e.xlarge"], "the project keeps the machine named for its next steps");
});
