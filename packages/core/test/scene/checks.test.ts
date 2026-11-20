import assert from "node:assert/strict";
import { test } from "node:test";

import { checkScene, compareVersions, type SceneReport } from "@rendr/core";

function report(overrides: Partial<SceneReport> = {}): SceneReport {
  return {
    file: "/tmp/planet.blend",
    fileSizeBytes: 1000,
    blenderVersion: "5.2.2",
    savedWithVersion: "5.2",
    scene: "Scene",
    engine: "CYCLES",
    frameStart: 1,
    frameEnd: 3600,
    frameStep: 1,
    fps: 30,
    resolution: { x: 1920, y: 1080, percentage: 100 },
    samples: 128,
    cyclesDevice: "GPU",
    hasCamera: true,
    outputFormat: "PNG",
    video: null,
    usesSequencer: false,
    hasAudio: false,
    objectCount: 10,
    externalFiles: [],
    simulations: [],
    notes: [],
    ...overrides,
  };
}

const config = { cloudBlenderVersion: "5.2.2" };
const codes = (r: SceneReport) => checkScene(r, config).map((issue) => issue.code);

test("a clean Cycles scene has no issues", () => {
  assert.deepEqual(checkScene(report(), config), []);
});

test("missing camera and missing files are errors", () => {
  const issues = checkScene(
    report({
      hasCamera: false,
      externalFiles: [{ kind: "image", name: "rock", path: "/x/rock.png", exists: false, packed: false, packable: true }],
    }),
    config,
  );
  assert.deepEqual(
    issues.filter((issue) => issue.severity === "error").map((issue) => issue.code),
    ["no-camera", "missing-file"],
  );
});

test("packed files aren't reported missing", () => {
  const packed = { kind: "image" as const, name: "rock", path: "/x/rock.png", exists: false, packed: true, packable: true };
  assert.deepEqual(codes(report({ externalFiles: [packed] })), []);
});

test("Blender version: newer is an error, older minor is a warning", () => {
  assert.deepEqual(codes(report({ savedWithVersion: "5.3" })), ["blender-newer"]);
  assert.deepEqual(codes(report({ savedWithVersion: "4.5" })), ["blender-older"]);
  assert.deepEqual(codes(report({ savedWithVersion: "5.2" })), []);
});

test("unbaked simulations warn, missing disk caches error", () => {
  const sim = { kind: "point_cache" as const, owner: "Flag / Cloth", onDisk: false, path: null, exists: null };
  assert.deepEqual(codes(report({ simulations: [{ ...sim, baked: false }] })), ["sim-not-baked"]);
  assert.deepEqual(
    codes(report({ simulations: [{ ...sim, baked: true, onDisk: true, path: "/x/cache", exists: false }] })),
    ["sim-cache-missing"],
  );
});

test("compareVersions compares numerically", () => {
  assert.ok(compareVersions("5.10.0", "5.2.2") > 0);
  assert.equal(compareVersions("5.2", "5.2.0"), 0);
});

test("files Blender can't pack must be inside the scene's folder", () => {
  const clip = { kind: "movie" as const, name: "plate", exists: true, packed: false, packable: false };
  assert.deepEqual(codes(report({ file: "/p/shot.blend", externalFiles: [{ ...clip, path: "/p/clips/plate.mp4" }] })), ["will-upload"]);
  assert.deepEqual(codes(report({ file: "/p/shot.blend", externalFiles: [{ ...clip, path: "/elsewhere/plate.mp4" }] })), ["outside-folder", "will-upload"]);
});

test("sound: frames can't carry it, and a video without an audio codec drops it", () => {
  const mp4 = (audioCodec: string) => ({ outputFormat: "FFMPEG", video: { container: "MPEG4", codec: "H264", audioCodec } });
  assert.deepEqual(codes(report({ hasAudio: true })), ["audio-not-saved"]);
  assert.deepEqual(codes(report({ hasAudio: true, ...mp4("NONE") })), ["video-silent"]);
  assert.deepEqual(codes(report({ hasAudio: true, ...mp4("AAC") })), []);
  assert.deepEqual(codes(report(mp4("NONE"))), []);
});
