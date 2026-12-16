import assert from "node:assert/strict";
import { test } from "node:test";
import { Productions, type Decision } from "../../src/production/productions.ts";
import { FakeStorage } from "../cloud/fakes.ts";

const brief = { prompt: "Clock mechanism", humans: false, sound: false, narration: false };

function setup() {
  const store = new FakeStorage();
  const director = new Productions(store);
  async function step(id: string, decision: Decision) {
    const { revision, next } = await director.status(id);
    return director.change({ productionId: id, revision, stage: next!.stage }, decision);
  }
  async function deliver(id: string, shots = 2) {
    const { claim, next } = await step(id, { action: "claim" });
    const stage = next!.stage;
    return step(id, {
      action: "submit", claim: claim!, artifact: `${stage}.json`, result: `Checked ${stage}`,
      shots: stage === "storyboard" ? shots : undefined,
    });
  }
  return { director, store, deliver, step };
}

test("one specialist, one reviewed handoff at a time, including every shot", async () => {
  const { director, store, step, deliver } = setup();
  const { productionId: id } = await director.start(brief);
  const stages = [
    "script", "storyboard", "assets", "environment",
    "shot-1-animation", "shot-1-camera", "shot-1-preview",
    "shot-2-animation", "shot-2-camera", "shot-2-preview",
    "continuity", "render", "edit", "verify",
  ];
  for (const stage of stages) {
    const result = await deliver(id);
    assert.equal(result.phase, "review");
    assert.equal(result.pending?.stage, stage);
    await assert.rejects(step(id, { action: "claim" }), /Production moved/);
    assert.equal((await step(id, { action: "approve" })).previous?.stage, stage);
  }
  const resumed = new Productions(store);
  assert.deepEqual((await resumed.list()).map((p) => p.productionId), [id]);
  const status = await resumed.status(id, "shot-1-preview");
  assert.deepEqual(status.stages, stages);
  assert.equal(status.phase, "done");
  assert.equal(status.next, undefined);
  assert.equal(status.handoff?.artifact, "shot-1-preview.json");
  assert.equal(store.routes.length, 0);
  await assert.rejects(resumed.change({ productionId: id, revision: status.revision, stage: "verify" }, { action: "claim" }));
});

test("two clients racing the same revision cannot both claim or approve; abandoned work cannot submit late", async () => {
  const { director, store, step } = setup();
  const { productionId, revision } = await director.start(brief);
  const position = { productionId, revision, stage: "script" };
  const other = new Productions(store);
  await assert.rejects(other.change({ ...position, stage: "render" }, { action: "claim" }));
  await assert.rejects(step(productionId, { action: "approve" }));
  const results = await Promise.allSettled([director, other].map((d) => d.change(position, { action: "claim" })));
  assert.equal(results.filter((x) => x.status === "rejected").length, 1);
  const winner = results.find((x) => x.status === "fulfilled")!.value;
  assert.ok(winner.claim);
  assert.equal("claim" in await other.status(productionId), false);
  await assert.rejects(step(productionId, { action: "claim" }));
  await step(productionId, { action: "release", reason: "old specialist stopped" });
  const replacement = await step(productionId, { action: "claim" });
  assert.equal(replacement.correction, "old specialist stopped");
  const submit = { action: "submit", result: "done", artifact: "script.md" } as const;
  await assert.rejects(step(productionId, { ...submit, claim: winner.claim }));
  const review = await step(productionId, { ...submit, claim: replacement.claim! });
  const approvals = await Promise.allSettled([director, other].map((d) =>
    d.change({ ...position, revision: review.revision }, { action: "approve" })));
  assert.equal(approvals.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await other.status(productionId)).next?.stage, "storyboard");
});

test("director can send a bad preview back to animation and invalidate all dependent approvals", async () => {
  const { director, step, deliver } = setup();
  const { productionId: id } = await director.start({ ...brief, humans: true, narration: true, sound: true });
  for (const stage of ["script", "narration", "storyboard", "assets", "characters", "environment", "shot-1-animation", "shot-1-camera"]) {
    assert.equal((await deliver(id)).pending?.stage, stage);
    await step(id, { action: "approve" });
  }
  await deliver(id);
  await assert.rejects(step(id, { action: "revise", from: "edit", reason: "future" }));
  const next = await step(id, { action: "revise", from: "shot-1-animation", reason: "Hand floats" });
  assert.equal(next.next?.stage, "shot-1-animation");
  assert.equal(next.previous?.stage, "environment");
  assert.equal(next.correction, "Hand floats");
  await assert.rejects(director.status(id, "shot-1-camera"));
  await deliver(id);
  await step(id, { action: "revise", from: "storyboard", reason: "Use one shot" });
  const seen = [];
  while ((await director.status(id)).next) {
    seen.push((await deliver(id, 1)).pending!.stage);
    await step(id, { action: "approve" });
  }
  assert.ok(seen.includes("sound"));
  assert.ok(!seen.includes("shot-2-animation"));
});

test("rejects invalid ids, missing evidence, and unbounded or missing shot counts without moving the cursor", async () => {
  const { director, step, deliver } = setup();
  await assert.rejects(director.status("../secret"));
  await assert.rejects(director.start({ ...brief, prompt: "  " }));
  const { productionId: id } = await director.start(brief);
  await deliver(id);
  await step(id, { action: "approve" });
  const { claim, revision } = await step(id, { action: "claim" });
  const submit = { action: "submit", claim: claim!, result: "board", artifact: "board.md" } as const;
  for (const shots of [undefined, 0, -1, 2.5, 61]) await assert.rejects(step(id, { ...submit, shots }));
  await assert.rejects(step(id, { ...submit, shots: 1, artifact: "" }));
  assert.equal((await director.status(id)).revision, revision);
});

test("one director and three sequential specialists deliver a narrated two-shot film with one review per shot", async () => {
  const { director, store, step } = setup();
  const { productionId: id } = await director.start({ ...brief, humans: true, narration: true, sound: true });
  const reviews = [
    ["director", ["script", "narration", "storyboard"]],
    ["art", ["assets", "characters", "environment"]],
    ["animation", ["shot-1-animation", "shot-1-camera", "shot-1-preview"]],
    ["animation", ["shot-2-animation", "shot-2-camera", "shot-2-preview"]],
    ["animation", ["continuity"]],
    ["animation", ["render"]],
    ["post-production", ["sound", "edit"]],
    ["director", ["verify"]],
  ] as const;
  for (const [department, stages] of reviews) {
    const { next, claim } = await step(id, { action: "claim" });
    assert.equal(next?.department, department);
    assert.equal(next?.stage, stages[0]);
    assert.deepEqual(next?.checkpoints.map((c) => c.stage), stages);
    assert.equal(next?.reviewAt, stages.at(-1));
    const handoffs = stages.map((stage) => ({
      stage, result: "checked", artifact: stage + ".json", shots: stage === "storyboard" ? 2 : undefined,
    }));
    await step(id, { action: "submit_group", claim: claim!, handoffs });
    const pending = await new Productions(store).status(id);
    assert.equal(pending.phase, "review");
    assert.deepEqual(pending.pendingCheckpoints?.map((item) => item.stage), stages);
    await assert.rejects(step(id, { action: "claim" }));
    await step(id, { action: "approve" });
    for (const stage of stages) assert.equal((await director.status(id, stage)).handoff?.artifact, stage + ".json");
  }
  const done = await director.status(id);
  assert.equal(done.phase, "done");
  assert.equal(done.revision, 3 * reviews.length);
  assert.equal(done.completed, 17);
  assert.equal(store.routes.length, 0);
});

test("a group cannot skip, reorder, smuggle in or partially commit checkpoints, including across shot boundaries", async () => {
  const { director, step } = setup();
  const { productionId: id } = await director.start(brief);
  const { claim, revision } = await step(id, { action: "claim" });
  const script = { stage: "script", result: "beats", artifact: "script.md" };
  const board = { stage: "storyboard", result: "board", artifact: "board.md", shots: 2 };
  const submit = { action: "submit_group", claim: claim! } as const;
  for (const handoffs of [[script], [board, script], [script, board, script], [script, { ...board, artifact: "" }], [script, { ...board, shots: 0 }]]) {
    await assert.rejects(step(id, { ...submit, handoffs }));
  }
  assert.equal((await director.status(id)).revision, revision);
  await assert.rejects(step(id, { ...submit, claim: "stale", handoffs: [script, board] }));
  await step(id, { ...submit, handoffs: [script, board] });
  await step(id, { action: "approve" });
  for (const stages of [["assets", "environment"], ["shot-1-animation", "shot-1-camera", "shot-1-preview"], ["shot-2-animation", "shot-2-camera", "shot-2-preview"]]) {
    const active = await step(id, { action: "claim" });
    assert.deepEqual(active.next?.checkpoints.map((c) => c.stage), stages);
    const handoffs = stages.map((stage) => ({ ...script, stage }));
    if (stages[0] === "shot-1-animation") {
      await assert.rejects(step(id, { ...submit, claim: active.claim!, handoffs: [...handoffs.slice(0, 2), { ...script, stage: "shot-2-animation" }] }));
    }
    await step(id, { ...submit, claim: active.claim!, handoffs });
    if (stages[0] === "shot-2-animation") break;
    await step(id, { action: "approve" });
  }
  const fix = await step(id, { action: "revise", from: "shot-1-camera", reason: "Crossed the line" });
  assert.equal(fix.next?.department, "animation");
  assert.deepEqual(fix.next?.checkpoints.map((c) => c.stage), ["shot-1-camera", "shot-1-preview"]);
  assert.equal(fix.previous?.stage, "shot-1-animation");
  assert.equal(fix.pendingCheckpoints, undefined);
});

test("a version-one production with a live claim or pending review resumes in the same department", async () => {
  const { director, store, step } = setup();
  const { productionId: id } = await director.start(brief);
  const key = `projects/productions/${id}.json`;
  const old = {
    schema: 1, brief, revision: 7,
    approved: [
      { stage: "script", result: "approved", artifact: "script.md" },
      { stage: "storyboard", result: "approved", artifact: "board.md", shots: 1 },
    ],
  };
  await store.write(key, JSON.stringify({ ...old, claim: "previous" }));
  const original = await store.read(key);
  assert.equal((await director.status(id)).next?.department, "art");
  assert.equal(await store.read(key), original);
  const asset = { stage: "assets", result: "licensed", artifact: "manifest.json" };
  await step(id, { action: "submit", claim: "previous", result: asset.result, artifact: asset.artifact });
  await store.write(key, JSON.stringify({ ...old, revision: 8, pending: asset }));
  assert.deepEqual((await director.status(id)).pendingCheckpoints, [asset]);
  const resumed = await step(id, { action: "approve" });
  assert.equal(resumed.revision, 9);
  assert.equal(resumed.next?.department, "art");
  assert.equal(resumed.next?.stage, "environment");
  assert.equal((await director.status(id, "storyboard")).handoff?.shots, 1);
  assert.equal(JSON.parse((await store.read(key))!).schema, 2);
});
