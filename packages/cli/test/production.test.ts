import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Productions } from "@rendr/core";
import { FakeStorage } from "../../core/test/cloud/fakes.ts";
import { audioCommand } from "../src/commands/audio.ts";
import { productionCommand } from "../src/commands/production.ts";

test("CLI can resume a production between commands and pass the approved script back to the host", async (t) => {
  const store = new FakeStorage();
  const run = async (...args: string[]) => {
    let output = "";
    const code = await productionCommand(args, () => new Productions(store), (line) => { output += line; });
    assert.equal(code, 0, output);
    return JSON.parse(output);
  };
  const { productionId: id } = await run("start", "A watchmaker at work", "--humans", "--narration", "--sound");
  assert.equal((await run("list", "--json"))[0].productionId, id);
  const { claim } = await run("claim", id, "0", "script");
  const pending = await run("submit", id, "1", "script", "--claim", claim, "--result", "10 seconds", "--artifact", "script.md");
  assert.equal(pending.phase, "review");
  assert.equal((await run("approve", id, "2", "script")).next.stage, "narration");
  const status = await run("status", id, "--stage", "script");
  assert.equal(status.handoff.artifact, "script.md");
  assert.deepEqual(status.brief, { prompt: "A watchmaker at work", humans: true, narration: true, sound: true });
  const folder = mkdtempSync(join(tmpdir(), "rendr-department-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, "board.json");
  writeFileSync(file, JSON.stringify([
    { stage: "narration", result: "10s", artifact: "voice.wav" },
    { stage: "storyboard", result: "two shots", artifact: "board.md", shots: 2 },
  ]));
  const active = await run("claim", id, "3", "narration");
  const group = await run("submit-group", id, "4", "narration", "--claim", active.claim, "--file", file);
  assert.equal(group.pendingCheckpoints.length, 2);
  const art = await run("approve", id, "5", "narration");
  assert.equal(art.next.department, "art");
  assert.deepEqual(art.next.checkpoints.map((c: { stage: string }) => c.stage), ["assets", "characters", "environment"]);
  assert.equal(store.routes.length, 0);
});

test("CLI rejects malformed decisions before connecting to the account", async () => {
  for (const args of [
    ["start", "story", "--claim", "token"], ["claim", "id", "0.5", "script"],
    ["approve", "id", "1"], ["submit", "id", "1", "script"], ["revise", "id", "1", "script"],
  ]) {
    const code = await productionCommand(args, () => assert.fail("unexpected account access"), () => {});
    assert.equal(code, 2);
  }
});

test("audio validates locally and sends only the requested script with --yes", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rendr-voice-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const productionId = "prod-" + "a".repeat(32);
  const file = join(dir, "voice.txt");
  writeFileSync(file, "The clock stopped.\n");
  const args = ["narration", productionId, "--file", file];
  const output: string[] = [];
  const print = (line: string) => output.push(line);
  const offline = () => assert.fail("unexpected connection");
  const rates = (unit: "credits" | "USD") => async () => ({ unit, narrationPer600Characters: 1, effectPer5Seconds: 1, musicPer30Seconds: 1 });
  const estimate = async (from: Parameters<typeof audioCommand>[3]) => {
    let printed = "";
    assert.equal(await audioCommand(args, offline, (line) => (printed = line), from), 0);
    const { estimatedCredits, estimatedCost } = JSON.parse(printed);
    return [estimatedCredits, estimatedCost];
  };
  assert.deepEqual(await estimate(rates("credits")), [5, undefined]);
  assert.deepEqual(await estimate(rates("USD")), [undefined, "$0.10"]);
  assert.deepEqual(await estimate(async () => assert.fail("signed out")), [undefined, undefined]);
  assert.equal(await audioCommand(args, offline, print, rates("USD")), 0);
  assert.doesNotMatch(output[0]!, /clock stopped/);
  assert.match(output[0]!, /No audio requested/);
  const voices = async () => ({ defaultVoice: "deep-male" as const, voices: [{ voice: "deep-male" as const, description: "Documentary" }] });
  const connect = () => ({
    voices,
    generate: async () => assert.fail("listing voices must not generate a clip"),
  });
  assert.equal(await audioCommand(["voices", "--json"], connect, print), 0);
  assert.deepEqual(JSON.parse(output.pop()!), await voices());
  assert.equal(await audioCommand([...args, "--voice", "calm-female", "--yes"], () => ({
    voices,
    async generate(request) {
      assert.deepEqual(request, { productionId, kind: "narration", voice: "calm-female", text: "The clock stopped." });
      return { productionId, kind: request.kind, file: "take.mp3", wordsFile: "words.json", wordCount: 3 };
    },
  }), print), 0);
  assert.equal(JSON.parse(output[1]!).wordsFile, "words.json");
});
