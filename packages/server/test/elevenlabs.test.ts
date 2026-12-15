import assert from "node:assert/strict";
import { test } from "node:test";
import { audioRequest } from "@rendr/core";
import { ElevenLabs } from "../src/elevenlabs.ts";

const productionId = "prod-" + "1".repeat(32);
const config = { apiKey: "rendr-test", voiceId: "narrator" };

test("effects and instrumental music use the proper ElevenLabs durations and only their own prompts", async () => {
  const calls: Request[] = [];
  const provider = new ElevenLabs(config, async (input, init) => {
    calls.push(new Request(input, init));
    return new Response("ID3sound");
  });
  for (const kind of ["effect", "music"] as const) {
    const result = await provider.generate({ productionId, kind, text: "Soft ticking", seconds: 3.25 });
    assert.equal(Buffer.from(result.audio, "base64").toString(), "ID3sound");
    assert.equal(result.words, undefined);
  }
  assert.equal(new URL(calls[0]!.url).pathname, "/v1/sound-generation");
  assert.deepEqual(await calls[0]!.json(), { text: "Soft ticking", duration_seconds: 3.25 });
  assert.equal(new URL(calls[1]!.url).pathname, "/v1/music");
  assert.deepEqual(await calls[1]!.json(), { prompt: "Soft ticking", music_length_ms: 3250, force_instrumental: true });
});

test("rejects bad input and incomplete provider responses", async () => {
  const input = { productionId, kind: "effect", text: "Click", seconds: 1 } as const;
  for (const change of [{ seconds: 31 }, { seconds: NaN }, { kind: "music" }, { text: " ".repeat(20) }, { text: "a".repeat(451) }, { productionId: "../escape" }]) {
    assert.throws(() => audioRequest({ ...input, ...change }));
  }
  const provider = new ElevenLabs(config, async () => new Response("Bad response"));
  await assert.rejects(provider.generate(input), /couldn't complete/);
  await assert.rejects(provider.generate({ productionId, kind: "narration", text: "Hi" }), /couldn't complete/);
});

test("a rejected timed v4 request never falls back or exposes provider details", async () => {
  const calls: Request[] = [];
  const provider = new ElevenLabs(config, async (input, init) => {
    calls.push(new Request(input, init));
    return new Response("sensitive provider details", { status: 422 });
  });
  await assert.rejects(provider.generate({ productionId, kind: "narration", text: "Hello", voice: "jeremy" }), (error: Error) => {
    assert.match(error.message, /eleven_v4/);
    assert.doesNotMatch(error.message, /sensitive|rendr-test/);
    return true;
  });
  assert.equal(calls.length, 1);
});
