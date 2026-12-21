import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { ApiKeys, CloudError, createGpu, DEFAULT_CONFIG, GPU_PATHS, GpuApi, ProductionAudio, RendrStorage, STORAGE_PROXY_ADDRESS, type AnalyticsEvent } from "@rendr/core";

import { MemoryAccountStore } from "../../core/test/account/fakes.ts";
import { FakeClock } from "../../core/test/cloud/fakes.ts";
import { createGpuServer, type GpuServerSettings } from "../src/server.ts";
import { FakeCloud } from "./fakes.ts";

/*
 * The rendr command's own services (createGpu: projects, the GPU service, storage), through the GPU server's real
 * routes, to rendr's AWS account in memory. File bodies go through the server's presigned requests to a stand-in S3.
 */

const MIA = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const SETTINGS: GpuServerSettings = {
  publicUrl: "https://gpu.test",
  siteUrl: "https://rendr.test",
  machineTokenSecret: "test-secret-0123456789abcdef0123456789",
  maxVcpusPerCustomer: 16,
  maxRunHours: 6,
  idleStopMinutes: 15,
  storageQuotaBytes: 10 ** 12,
  downloadBytesPerDay: 10 ** 12,
  bucket: "rendr-data-1-us-east-1",
  region: "us-east-1",
  version: "dev",
};

async function world(balanceMicros = 50_000_000, audioFetch?: typeof fetch, audioDailyLimit = 10, voices?: NonNullable<GpuServerSettings["elevenLabs"]>["voices"]) {
  const clock = new FakeClock();
  const store = new MemoryAccountStore();
  store.now = () => clock.now();
  const cloud = new FakeCloud(clock);
  const settings = audioFetch ? { ...SETTINGS, elevenLabs: { apiKey: "private-rendr-test-key", voiceId: "RendrVoice", voices }, audioDailyLimit } : SETTINGS;
  const events: AnalyticsEvent[] = [];
  const server = createGpuServer({ store, cloud, clock, settings, audioFetch, log: () => {}, analytics: { capture: async (event) => void events.push(event) } });
  store.accounts.set(MIA, { userId: MIA, email: "mia@example.com", balanceMicros });
  const { token } = await new ApiKeys({ store, clock }).create(MIA, "rendr on test");
  let failPart: number | undefined;
  const parts: number[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.startsWith(SETTINGS.publicUrl)) return server.handle(new Request(url, init));
    const part = /\/part\?.*number=(\d+)/.exec(url)?.[1];
    if (part) {
      if (Number(part) === failPart) {
        failPart = undefined;
        throw new TypeError("fetch failed");
      }
      parts.push(Number(part));
    }
    return cloud.storage.s3Fetch(input as string, init);
  };
  const account = { withKey: <T>(call: (key: string) => Promise<T>) => call(token) };
  const gpu = createGpu({ ...DEFAULT_CONFIG, gpuUrl: SETTINGS.publicUrl, machine: "g6.xlarge" }, { account, fetch: fetchFn });
  const api = new GpuApi({ gpuUrl: SETTINGS.publicUrl, account, fetch: fetchFn });
  const storage = new RendrStorage(api, fetchFn);
  return { clock, store, cloud, server, gpu, storage, api, settings, parts, events, failNextPart: (number: number) => (failPart = number) };
}

test("a project starts on the server: its records in the customer's folder, its machine tagged and alarmed", async () => {
  const { gpu, cloud } = await world();
  const { projectId } = await gpu.projects.init("Shot");
  assert.ok(cloud.storage.objects.has(`projects/${MIA}/${projectId}/project.json`));
  assert.ok(cloud.storage.objects.has(`projects/${MIA}/${projectId}/machine/project-machine.py`));
  const [launch] = cloud.launches;
  assert.equal(launch!.owner, MIA);
  assert.equal(launch!.jobId, projectId);
  assert.ok(launch!.startupScript.includes(`PROJECT_URL="${STORAGE_PROXY_ADDRESS}/projects/${projectId}"`), "machines reach their files through their storage proxy");
  assert.equal(cloud.alarm.ensured.length, 1, "the server made its alarm");
  const status = await gpu.projects.follow(projectId, { waitMs: 0 });
  assert.deepEqual([status.projectId, status.action, status.done], [projectId, "init", false], "status reads through the server too");
});

test("a customer with less than $10 is told to top up, and nothing starts", async () => {
  const { gpu, cloud } = await world(4_000_000);
  await assert.rejects(gpu.projects.init("Shot"), (error) => error instanceof CloudError && error.code === "balance" && /\$4\.00.*rendr\.test\/dashboard/.test(error.message));
  await assert.rejects(gpu.service.start({ waitMs: 0 }), (error) => error instanceof CloudError && error.code === "balance");
  assert.equal(cloud.launches.length, 0);
});

test("a plain GPU machine starts, shows, and stops through the server", async () => {
  const { gpu, cloud } = await world();
  const started = await gpu.service.start({ waitMs: 0 });
  assert.equal(started.state, "starting");
  assert.equal(cloud.launches[0]!.kind, "gpu");
  assert.match(cloud.launches[0]!.startupScript, /^#!\/bin\/bash\n# rendr: this machine's storage/);
  assert.equal((await gpu.service.status()).machineId, cloud.machines[0]!.id);
  await gpu.service.stop({ waitMs: 0 });
  assert.equal(cloud.machines[0]!.state, "terminated");
});

test("a big upload stopped part way carries on from the parts S3 kept, and downloads resume too", async () => {
  const { storage, cloud, store, parts, failNextPart } = await world();
  const folder = mkdtempSync(join(tmpdir(), "rendr-e2e-"));
  const file = join(folder, "fluid.vdb");
  const content = randomBytes(40 * 1024 * 1024 + 123);
  writeFileSync(file, content);
  failNextPart(2);
  await assert.rejects(storage.upload("projects/p-1/files/fluid.vdb", file, { resume: true }), (error) => error instanceof CloudError && error.code === "unreachable");
  const sentFirst = [...parts];
  await storage.upload("projects/p-1/files/fluid.vdb", file, { resume: true });
  const sentAgain = parts.slice(sentFirst.length);
  assert.ok(sentAgain.includes(2), "the part that failed is sent");
  assert.ok(sentFirst.every((part) => !sentAgain.includes(part)), `parts S3 kept aren't sent again (${sentFirst} then ${sentAgain})`);
  assert.ok(cloud.storage.objects.get(`projects/${MIA}/p-1/files/fluid.vdb`)!.body.equals(content));
  assert.equal(store.stored.get(MIA), content.length, "counted once, at its size, though it took two tries");
  assert.equal(store.uploads.size, 0);

  const target = join(folder, "back.vdb");
  writeFileSync(`${target}.part`, content.subarray(0, 1000));
  writeFileSync(`${target}.part.etag`, cloud.storage.objects.get(`projects/${MIA}/p-1/files/fluid.vdb`)!.etag);
  await storage.download("projects/p-1/files/fluid.vdb", target);
  assert.ok(readFileSync(target).equals(content));
  assert.equal(store.downloads.get(MIA)?.bytes, content.length - 1000, "only what was left to fetch is counted");
});

test("a film's production is recorded only with rendr's skills, which the one-time purchase gives without a plan", async () => {
  const { gpu, store, cloud } = await world(0);
  const brief = { prompt: "A watch", humans: false, narration: false, sound: false };
  const records = () => [...cloud.storage.objects.keys()].filter((key) => key.startsWith(`projects/${MIA}/productions/`));
  await assert.rejects(gpu.productions.start(brief), (error) =>
    error instanceof CloudError && error.code === "balance" && /\$29.*https:\/\/rendr\.test\/dashboard\?tab=billing.*Nothing was recorded/.test(error.message));
  assert.deepEqual(records(), []);
  store.accounts.get(MIA)!.ownsSkills = true;
  const { productionId, revision } = await gpu.productions.start(brief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  assert.deepEqual(records(), [`projects/${MIA}/productions/${productionId}.json`]);
  // The skills build in the user's own Blender: rendr's cloud still takes a plan or a balance.
  await assert.rejects(gpu.projects.init("Shot"), (error) => error instanceof CloudError && error.code === "balance");
  assert.equal(cloud.launches.length, 0);
});

test("production handoffs persist in the customer's own folder without starting a machine", async () => {
  const { gpu, cloud, storage, store } = await world(0);
  store.accounts.get(MIA)!.ownsSkills = true;
  const { productionId, revision } = await gpu.productions.start({ prompt: "A watch", humans: false, narration: false, sound: false });
  const position = { productionId, revision, stage: "script" };
  const race = await Promise.allSettled([1, 2].map(() => gpu.productions.change(position, { action: "claim" })));
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await gpu.productions.status(productionId)).phase, "working");
  assert.ok(cloud.storage.objects.has(`projects/${MIA}/productions/${productionId}.json`));
  assert.equal((await storage.list("projects/productions/")).length, 1);
  assert.equal(cloud.launches.length, 0);
});

const audioBrief = { prompt: "Private details of a watch", humans: false, narration: true, sound: true };

test("Rendr provides the ElevenLabs voice and key, aligns narration and reuses one private take", async (t) => {
  const calls: Request[] = [];
  const mp3 = Buffer.from("ID3voice");
  const { gpu, api, cloud, store, server, clock } = await world(1_000_000, async (input, init) => {
    calls.push(new Request(input, init));
    return Response.json({
      audio_base64: mp3.toString("base64"),
      alignment: {
        characters: [..."Hi all"],
        character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4, 0.5],
        character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
      },
    });
  }, 1);
  const dir = mkdtempSync(join(tmpdir(), "rendr-speech-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const audio = new ProductionAudio(api, dir);
  assert.deepEqual((await audio.voices()).voices.map((v) => v.voice), ["default"]);
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  const request = { productionId, kind: "narration", text: "Hi all" } as const;
  await assert.rejects(audio.generate(request), /claimed narration/);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  await assert.rejects(api.call(GPU_PATHS.audio, { ...request, kind: "music", seconds: 4 }), /claimed sound/);
  await assert.rejects(api.call(GPU_PATHS.audio, { ...request, seconds: 1 }), /Omit seconds/);
  const race = await Promise.allSettled([audio.generate(request), audio.generate(request)]);
  const first = race.find((r) => r.status === "fulfilled");
  assert.ok(first, JSON.stringify(race));
  const take = first.value;
  assert.deepEqual(readFileSync(take.file), mp3);
  assert.equal(take.wordCount, 2);
  assert.deepEqual(JSON.parse(readFileSync(take.wordsFile!, "utf8")), [
    { w: "Hi", start: 0, end: 0.2 }, { w: "all", start: 0.3, end: 0.6 },
  ]);
  writeFileSync(take.file, "local edit");
  const replay = await audio.generate(request);
  assert.deepEqual(readFileSync(replay.file), mp3);
  assert.equal(readFileSync(take.file, "utf8"), "local edit");
  await assert.rejects(audio.generate({ ...request, text: "more" }), /daily audio limit/);
  const other = "66b4a8a7-bb9f-426f-94b4-60a13e0ca514";
  store.accounts.set(other, { userId: other, email: "other@example.com", balanceMicros: 50_000_000 });
  const { token } = await new ApiKeys({ store, clock }).create(other, "test");
  for (const key of ["", token]) {
    const response = await server.handle(new Request(SETTINGS.publicUrl + GPU_PATHS.audio, {
      method: "POST", headers: { authorization: "Bearer " + key }, body: JSON.stringify(request),
    }));
    assert.equal((await response.json()).code, key ? "not-found" : "sign-in");
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "https://api.elevenlabs.io/v1/text-to-speech/RendrVoice/with-timestamps?output_format=mp3_44100_128");
  assert.equal(calls[0]!.headers.get("xi-api-key"), "private-rendr-test-key");
  assert.equal(calls[0]!.redirect, "error");
  assert.deepEqual(await calls[0]!.json(), { text: "Hi all", model_id: "eleven_v4" });
  for (const { body } of cloud.storage.objects.values()) assert.ok(!body.includes("private-rendr-test-key"));
  assert.equal((await store.account(MIA))?.balanceMicros, 900_000, "one take is charged once, and replays are free");
  assert.equal(cloud.launches.length, 0);
});

test("Rendr audio fails closed and keeps provider authentication errors separate from Rendr sign-in", async () => {
  let calls = 0;
  const fail: typeof fetch = async () => {
    calls++;
    return new Response("private-rendr-test-key", { status: 401 });
  };
  for (const [balance, provider, expected] of [
    [100_000, undefined, /not enabled/], [99_999, fail, /costs \$0\.10 and the Rendr balance is \$0\.09/], [100_000, fail, /couldn't complete/],
  ] as const) {
    const { api, gpu, store } = await world(balance, provider);
    const { productionId, revision } = await gpu.productions.start(audioBrief);
    await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
    const input = { productionId, kind: "narration", text: "Hi", apiKey: "ignored" };
    await assert.rejects(api.call(GPU_PATHS.audio, input), (error) => {
      assert.ok(error instanceof CloudError && error.code !== "sign-in");
      assert.doesNotMatch(error.message, /private-rendr-test-key/);
      assert.match(error.message, expected);
      return true;
    });
    assert.equal((await store.account(MIA))!.balanceMicros, balance, "a clip that wasn't made costs nothing");
    if (provider && balance === 100_000) await assert.rejects(api.call(GPU_PATHS.audio, input), /requested recently/);
  }
  assert.equal(calls, 1);
});

test("post-production generates effects and music, sharing a daily allowance across midnight retries", async () => {
  const attempts: string[] = [];
  const { api, clock, events, gpu, settings, store } = await world(1_000_000, async (input, init) => {
    attempts.push(new URL(new Request(input, init).url).pathname);
    return attempts.length === 1 ? new Response(null, { status: 503 }) : new Response("ID3music");
  }, 1);
  const { productionId } = await gpu.productions.start({ ...audioBrief, narration: false });
  for (const stage of ["script", "assets", "shot-1-animation", "continuity", "render", "sound"]) {
    const position = { productionId, stage };
    const { revision } = await gpu.productions.status(productionId);
    const active = await gpu.productions.change({ ...position, revision }, { action: "claim" });
    if (stage === "sound") break;
    const handoffs = active.next!.checkpoints.map(({ stage }) => ({
      stage, result: "test", artifact: "test.json", shots: stage === "storyboard" ? 1 : undefined,
    }));
    const review = await gpu.productions.change({ ...position, revision: active.revision }, {
      action: "submit_group", claim: active.claim!, handoffs,
    });
    await gpu.productions.change({ ...position, revision: review.revision }, { action: "approve" });
  }
  clock.time = Date.parse("2026-11-18T23:59:59Z");
  const click = { productionId, kind: "effect", text: "a click", seconds: 1 };
  const music = { productionId, kind: "music", text: "ticking", seconds: 4 };
  await assert.rejects(api.call(GPU_PATHS.audio, click), /couldn't complete/);
  await assert.rejects(api.call(GPU_PATHS.audio, music), /daily audio limit/);
  clock.time += 2_000;
  await assert.rejects(api.call(GPU_PATHS.audio, click), /requested recently/);
  const score = await api.call(GPU_PATHS.audio, music);
  settings.elevenLabs!.voiceId = "NewNarrator";
  assert.deepEqual(await api.call(GPU_PATHS.audio, music), score);
  clock.time += 86_400_000;
  const sound = await api.call(GPU_PATHS.audio, click);
  settings.elevenLabs!.voiceId = "ThirdNarrator";
  assert.deepEqual(await api.call(GPU_PATHS.audio, click), sound);
  assert.deepEqual(attempts, ["/v1/sound-generation", "/v1/music", "/v1/sound-generation"]);
  const made = new Map(events.filter((one) => one.event === "audio generated").map((one) => [`${one.id} ${one.at}`, one.properties!.kind]));
  assert.deepEqual([...made.values()], ["music", "effect"],
    "only new, paid clips count, once each in PostHog (one id and time per charge): not the failed one, nor a saved clip handed back");
  assert.deepEqual(store.entries.map((entry) => [entry.kind, entry.amountMicros]), [
    ["audio", -20_000], ["audio-refund", 20_000], ["audio", -120_000], ["audio", -20_000],
  ], "a prepaid customer pays for each clip delivered, once");
});

test("the voice catalog exposes only available styles and keeps identical scripts separate by narrator", async (t) => {
  const calls: string[] = [];
  const { gpu, api } = await world(1_000_000, async (input, init) => {
    const request = new Request(input, init);
    calls.push(new URL(request.url).pathname);
    assert.deepEqual(await request.json(), { text: "Hi", model_id: "eleven_v4" });
    return Response.json({
      audio_base64: Buffer.from("ID3take" + calls.length).toString("base64"),
      alignment: { characters: ["H", "i"], character_start_times_seconds: [0, 0.1], character_end_times_seconds: [0.1, 0.2] },
    });
  }, 2, { "deep-male": "RendrVoice", "energetic-female": "SecondVoice" });
  const dir = mkdtempSync(join(tmpdir(), "rendr-catalog-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const audio = new ProductionAudio(api, dir);
  const catalog = await audio.voices();
  assert.equal(catalog.defaultVoice, "deep-male");
  assert.deepEqual(catalog.voices.map((v) => v.voice), ["deep-male", "energetic-female"]);
  assert.doesNotMatch(JSON.stringify(catalog), /RendrVoice|SecondVoice|private-rendr-test-key/);
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  const request = { productionId, kind: "narration", text: "Hi" } as const;
  await assert.rejects(audio.generate({ ...request, voice: "calm-female" }), /unavailable/);
  for (const extra of [{ voice: "SecondVoice" }, { voice: "__proto__" }, { voiceId: "SecondVoice" }]) {
    await assert.rejects(api.call(GPU_PATHS.audio, { ...request, ...extra }), /production_voices/);
  }
  assert.equal(calls.length, 0);
  const first = await audio.generate(request);
  assert.equal(first.voice, "deep-male");
  const alternate = await audio.generate({ ...request, voice: "energetic-female" });
  assert.equal(alternate.voice, "energetic-female");
  assert.notDeepEqual(readFileSync(first.file), readFileSync(alternate.file));
  const replay = await audio.generate({ ...request, voice: "deep-male" });
  assert.deepEqual(readFileSync(first.file), readFileSync(replay.file));
  assert.deepEqual(calls, ["/v1/text-to-speech/RendrVoice/with-timestamps", "/v1/text-to-speech/SecondVoice/with-timestamps"]);
});

test("Jeremy uses the advertised v4 settings, preserves cadence and skips legacy takes", async (t) => {
  const calls: Request[] = [];
  const text = "One turn.\nStill nothing.\n\nThen... it spins!";
  const profile = { model_id: "eleven_v4", voice_settings: { stability: 0.2, similarity_boost: 0.75, clone_strength: 0 } };
  const { gpu, api, cloud } = await world(1_000_000, async (input, init) => {
    calls.push(new Request(input, init));
    const characters = [...text];
    return Response.json({
      audio_base64: Buffer.from("ID3fresh").toString("base64"),
      alignment: {
        characters,
        character_start_times_seconds: characters.map((_, i) => i / 10),
        character_end_times_seconds: characters.map((_, i) => (i + 1) / 10),
      },
    });
  }, 1, { jeremy: "RendrVoice" });
  const dir = mkdtempSync(join(tmpdir(), "rendr-jeremy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const audio = new ProductionAudio(api, dir);
  const catalog = await audio.voices();
  assert.equal(catalog.defaultVoice, "jeremy");
  assert.deepEqual(catalog.voices[0]?.profile, profile);
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  const request = { productionId, kind: "narration", text } as const;
  const oldDigest = createHash("sha256").update(JSON.stringify([request, "RendrVoice"])).digest("hex");
  await cloud.storage.writeIf(`jobs/audio/${MIA}/${oldDigest}.json`, JSON.stringify({ audio: "b2xk" }), undefined);
  const take = await audio.generate({ ...request, voice: "jeremy" });
  assert.equal(take.voice, "jeremy");
  assert.deepEqual(take.profile, profile);
  assert.equal(take.wordCount, 7);
  const saved = JSON.parse(readFileSync(join(take.file, "..", "profile.json"), "utf8"));
  assert.deepEqual(saved, { voice: "jeremy", profile });
  const replay = await audio.generate(request);
  assert.deepEqual(replay.profile, profile);
  assert.equal(readFileSync(replay.file, "utf8"), "ID3fresh");
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0]!.url).pathname, "/v1/text-to-speech/RendrVoice/with-timestamps");
  assert.deepEqual(await calls[0]!.json(), { text, ...profile });
});

test("a failed ElevenLabs call returns the subscriber's reserved narration credits", async () => {
  const { api, gpu, store } = await world(0, async () => new Response(null, { status: 401 }));
  store.accounts.get(MIA)!.subscription = {
    plan: "creator", credits: 5, until: Date.now()+86400000, cancelling: false,
    status: "active", subscriptionId: "sub", customerId: "cust",
  };
  const debits: string[] = [];
  const returns: string[] = [];
  Object.assign(store, {
    async pendingAudio() { return []; },
    async completeAudio() { return true; },
    async chargeAudio(user: string, credits: number, _priceMicros: number, ref: string) {
      assert.equal(user, MIA);
      assert.equal(credits, 5);
      debits.push(ref);
      return "charged";
    },
    async refundAudio(user: string, ref: string) {
      assert.equal(user, MIA);
      returns.push(ref);
    },
  });
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  await assert.rejects(api.call(GPU_PATHS.audio, { productionId, kind: "narration", text: "Hello" }), /couldn't complete/);
  assert.equal(debits.length, 1);
  assert.deepEqual(returns, debits);
});

test("a rejected debit leaves the last daily slot and immediate retry available", async () => {
  let providerCalls = 0;
  const { api, gpu, store, cloud } = await world(0, async () => {
    providerCalls++;
    return Response.json({
      audio_base64: Buffer.from("ID3voice").toString("base64"),
      alignment: { characters: ["H", "i"], character_start_times_seconds: [0, 0.1], character_end_times_seconds: [0.1, 0.2] },
    });
  }, 1);
  store.accounts.get(MIA)!.subscription = {
    plan: "creator", credits: 5, until: Date.now() + 86400000, cancelling: false,
    status: "active", subscriptionId: "sub", customerId: "customer",
  };
  let chargeAttempts = 0;
  const creditsReturned: string[] = [];
  Object.assign(store, {
    async pendingAudio() { return []; },
    async completeAudio() { return true; },
    async chargeAudio() { return ++chargeAttempts === 1 ? "balance" : "charged"; },
    async refundAudio(_user: string, ref: string) { creditsReturned.push(ref); },
  });
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  const request = { productionId, kind: "narration", text: "Hi" };
  const generate = () => api.call(GPU_PATHS.audio, request);
  await assert.rejects(generate(), /remaining credits/);
  assert.equal(providerCalls, 0);
  const write = cloud.storage.writeIf.bind(cloud.storage);
  cloud.storage.writeIf = async (...args) => args[0].endsWith("/usage.json") ? false : write(...args);
  await assert.rejects(generate(), /Another audio request/);
  assert.equal(creditsReturned.length, 1, "losing the daily reservation releases the debit");
  assert.equal(providerCalls, 0);
  cloud.storage.writeIf = write;
  await generate();
  assert.equal(providerCalls, 1);
  assert.equal(chargeAttempts, 3);
});

test("a replacement server refunds missing audio and confirms only the saved take after a lost acknowledgement", async () => {
  const { api, gpu, store, cloud, clock, settings, events } = await world(0, async () => Response.json({
    audio_base64: Buffer.from("ID3voice").toString("base64"),
    alignment: { characters: ["H", "i"], character_start_times_seconds: [0, 0.1], character_end_times_seconds: [0.1, 0.2] },
  }));
  store.accounts.get(MIA)!.subscription = {
    plan: "creator", credits: 15, until: clock.now() + 86400000, cancelling: false,
    status: "active", subscriptionId: "sub", customerId: "customer",
  };
  const pending = new Map<string, string>();
  const confirmed: string[] = [];
  const refunded: string[] = [];
  const started = clock.now();
  let online = false;
  Object.assign(store, {
    async chargeAudio(_user: string, _credits: number, _priceMicros: number, ref: string, digest: string) {
      pending.set(ref, digest);
      return "charged";
    },
    async pendingAudio(before: number) {
      return started < before ? [...pending].map(([ref, digest]) => ({ userId: MIA, ref, digest })) : [];
    },
    async completeAudio(_user: string, ref: string) {
      if (!online) throw new Error("acknowledgement unavailable");
      if (pending.delete(ref)) confirmed.push(ref);
      return confirmed.includes(ref);
    },
    async refundAudio(_user: string, ref: string) {
      refunded.push(ref);
      pending.delete(ref);
    },
  });
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  const request = { productionId, kind: "narration", text: "Hi" };
  await assert.rejects(api.call(GPU_PATHS.audio, request));
  assert.equal(pending.size, 1);
  const [ref, digest] = [...pending][0]!;
  pending.set("earlier", digest);
  pending.set("interrupted", "0".repeat(64));
  const replacement = createGpuServer({ store, cloud, clock, settings, log: () => {}, analytics: { capture: async (event) => void events.push(event) } });
  online = true;
  await replacement.audio.recover();
  assert.equal(pending.size, 3, "live requests are left alone");
  clock.time += 120_001;
  await replacement.audio.recover();
  await replacement.audio.recover();
  assert.deepEqual(confirmed, [ref]);
  assert.deepEqual(refunded, ["earlier", "interrupted"]);
  const replay = await replacement.audio.generate(MIA, request);
  assert.equal("chargeRef" in replay, false);
  assert.equal("chargedAt" in replay, false);
  assert.deepEqual(await api.call(GPU_PATHS.audio, request), replay);
  const made = events.filter((one) => one.event === "audio generated");
  assert.ok(made.length >= 1, "the clip recovery confirmed is counted");
  assert.deepEqual(new Set(made.map((one) => `${one.id} ${one.at} ${one.properties!.kind}`)), new Set([`${made[0]!.id} ${started} narration`]),
    "every report of it is the same event, at the time it was charged");
  clock.time += 3_600_000;
  await api.call(GPU_PATHS.audio, request);
  assert.equal(events.filter((one) => one.event === "audio generated").length, made.length, "a later replay isn't reported");
});

test("recovery during a slow storage write fences the refunded clip on both delivery and replay", async () => {
  let calls = 0;
  const { server, gpu, store, cloud, clock } = await world(0, async () => Response.json({
    audio_base64: Buffer.from("ID3take" + ++calls).toString("base64"),
    alignment: { characters: ["A"], character_start_times_seconds: [0], character_end_times_seconds: [0.2] },
  }));
  store.accounts.get(MIA)!.subscription = {
    plan: "creator", credits: 10, until: clock.now() + 86400000, cancelling: false,
    status: "active", subscriptionId: "sub", customerId: "customer",
  };
  const pending = new Map<string, string>();
  const settled = new Set<string>();
  const refunded = new Set<string>();
  Object.assign(store, {
    async chargeAudio(_user: string, _credits: number, _priceMicros: number, ref: string, digest: string) {
      pending.set(ref, digest);
      return "charged";
    },
    async pendingAudio() { return [...pending].map(([ref, digest]) => ({ userId: MIA, ref, digest })); },
    async completeAudio(_user: string, ref: string) {
      if (pending.delete(ref)) settled.add(ref);
      return settled.has(ref);
    },
    async refundAudio(_user: string, ref: string) {
      if (pending.delete(ref)) refunded.add(ref);
    },
  });
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  const generate = () => server.audio.generate(MIA, { productionId, kind: "narration", text: "A" });
  const write = cloud.storage.writeIf.bind(cloud.storage);
  cloud.storage.writeIf = async (...args) => {
    if (!args[0].endsWith("/usage.json")) {
      clock.time += 120_001;
      await server.audio.recover();
    }
    return write(...args);
  };
  await assert.rejects(generate(), /refunded/);
  assert.equal(refunded.size, 1);
  assert.equal(settled.size, 0);
  cloud.storage.writeIf = write;
  const replacement = await generate();
  assert.equal(calls, 2, "the refunded file was never served");
  assert.equal(settled.size, 1);
  assert.deepEqual(await generate(), replacement);
  assert.equal(calls, 2, "the paid replacement can be replayed");
});

test("overlapping binary replacements subtract the original file only once", async () => {
  const { server, store, cloud } = await world();
  const write = (name: string, bytes: Buffer) => server.storage.writeBytes(MIA, "projects/p-test/files/" + name, bytes);
  await write("other", Buffer.alloc(3000));
  await write("image", Buffer.alloc(2000));
  const race = await Promise.allSettled([write("image", Buffer.alloc(500, 1)), write("image", Buffer.alloc(500, 2))]);
  const failures = race.filter(result => result.status === "rejected");
  assert.equal(failures.length, 1);
  assert.equal(failures[0]!.reason.code, "busy");
  assert.equal(await store.storedBytes(MIA), 3500);
  await write("image", Buffer.from([0xff, 0x00]));
  assert.equal(await store.storedBytes(MIA), 3002);
  assert.equal(await cloud.storage.size(`projects/${MIA}/p-test/files/image`), 2);
});

test("over remote MCP, the animation guide, its command and a production need rendr's skills; the GPU guide doesn't", async () => {
  const { server, store } = await world(0);
  const token = "rma_" + randomBytes(32).toString("base64url");
  Object.assign(store, { async mcpConnection(hash: string) {
    return hash === createHash("sha256").update(token).digest("hex") ? { userId: MIA, clientName: "Test client" } : null;
  } });
  const post = async (method: string, params = {}) => (await server.handle(new Request(SETTINGS.publicUrl + "/mcp", {
    method: "POST", headers: { origin: SETTINGS.siteUrl, authorization: "Bearer " + token, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }))).json();
  const call = async (name: string, args = {}) => (await post("tools/call", { name, arguments: args })).result;
  const skills = /\$29.*https:\/\/rendr\.test\/dashboard\?tab=billing/;
  const guide = await call("rendr_guide", { mode: "animation" });
  assert.equal(guide.isError, true);
  assert.match(guide.content[0].text, skills);
  assert.match((await post("prompts/get", { name: "animation" })).result.messages[0].content.text, skills);
  assert.equal((await call("production_start", { prompt: "A clock ticks", humans: false, narration: false, sound: false })).isError, true);
  assert.equal((await call("rendr_guide", { mode: "gpu" })).isError, undefined);
  assert.equal(JSON.parse((await call("account_status")).content[0].text).skills, false);

  store.accounts.get(MIA)!.ownsSkills = true;
  assert.equal((await call("rendr_guide", { mode: "animation" })).isError, undefined);
  assert.doesNotMatch((await post("prompts/get", { name: "animation" })).result.messages[0].content.text, skills);
  assert.equal((await call("production_start", { prompt: "A clock ticks", humans: false, narration: false, sound: false })).isError, undefined);
  assert.equal(JSON.parse((await call("account_status")).content[0].text).skills, true);
});

test("remote MCP has no local filesystem tools, scopes storage and authenticates every request", async () => {
  const { server, store, cloud, clock, gpu } = await world(50_000_000, async () => Response.json({
    audio_base64: Buffer.from("ID3take").toString("base64"),
    alignment: { characters: ["H", "i"], character_start_times_seconds: [0, 0.1], character_end_times_seconds: [0.1, 0.2] },
  }));
  const token = "rma_" + randomBytes(32).toString("base64url");
  const other = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c";
  let user: string | null = MIA;
  Object.assign(store, { async mcpConnection(hash: string, resource: string) {
    assert.equal(resource, SETTINGS.siteUrl + "/mcp");
    return hash === createHash("sha256").update(token).digest("hex") && user ? { userId: user, clientName: "Test client" } : null;
  } });
  const post = (method: string, params = {}, auth = token, origin = SETTINGS.siteUrl) =>
    server.handle(new Request(SETTINGS.publicUrl + "/mcp", {
      method: "POST", headers: { origin, authorization: "Bearer " + auth, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }));
  const denied = await post("tools/list", {}, "rendr_" + token.slice(4));
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("www-authenticate")!, /oauth-protected-resource\/mcp/);
  assert.equal((await post("tools/list", {}, token, "https://elsewhere.example")).status, 403);
  const init = await (await post("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).json();
  assert.equal(init.result.serverInfo.name, "rendr");
  const tools = (await (await post("tools/list")).json()).result.tools.map((t: {name:string}) => t.name);
  for (const name of ["production_start", "project_preview", "project_render", "project_exec", "production_audio", "gpu_start"]) assert.ok(tools.includes(name));
  for (const name of ["project_pull", "scene_check", "account_login"]) assert.ok(!tools.includes(name));
  const call = async (name: string, args = {}, fail = false) => {
    const response = await post("tools/call", { name, arguments: args });
    const { result, error } = await response.json();
    assert.ok(result, JSON.stringify(error));
    assert.equal(!!result.isError, fail, result.content[0].text.slice(0, 250));
    if (!fail) return JSON.parse(result.content[0].text);
  };
  const prepaid = await call("account_status");
  assert.equal(prepaid.canStart, true);
  assert.deepEqual([prepaid.usdPerHour["g6.xlarge"], prepaid.audioRates.unit, prepaid.audioRates.narrationPer600Characters], [1.39, "USD", 0.1]);
  assert.ok((await call("rendr_guide", { mode: "animation", resource: "scripts/camera-take.py" })).guide.includes("bake_take"));
  const { prompts } = (await (await post("prompts/list")).json()).result;
  assert.deepEqual(prompts.map((p: { name: string; arguments?: unknown[] }) => [p.name, p.arguments?.length ?? 0]), [["animation", 0], ["gpu", 0]]);
  for (const mode of ["animation", "gpu"]) {
    const { messages } = (await (await post("prompts/get", { name: mode })).json()).result;
    assert.equal(messages.length, 1);
    const { guide } = await call("rendr_guide", { mode });
    assert.ok(messages[0].content.text.endsWith(guide), "the command carries the whole guide, so it doesn't depend on the agent reading it");
  }
  await call("project_init", {}, true);
  assert.equal(cloud.launches.length, 0);
  const brief = { prompt: "A clock ticks", humans: false, narration: false, sound: false };
  const production = await call("production_start", brief);
  assert.equal((await call("production_status", { productionId: production.productionId })).next.stage, "script");
  const { projectId, runId } = await call("project_init", { confirmed: true, name: "Example" });
  assert.equal(cloud.launches.length, 1);
  assert.equal(cloud.launches[0]!.owner, MIA);
  const args = { projectId, data: Buffer.from("example").toString("base64") };
  await call("project_upload", { ...args, path: "../escape" }, true);
  await call("project_upload", { ...args, path: "/etc/hosts" }, true);
  await call("project_upload", { ...args, path: "scene.blend" }, true);
  await call("project_upload", { ...args, path: "textures/dial.png" });
  assert.equal(cloud.storage.objects.get(`projects/${MIA}/${projectId}/files/textures/dial.png`)?.body.toString(), "example");
  await cloud.storage.write(`projects/${MIA}/${projectId}/runs/${runId}/preview.png`, "preview");
  const status = await call("project_status", { projectId });
  const key = status.outputs[0].key;
  const download = await call("download_file", { key });
  assert.equal(await (await cloud.storage.s3Fetch(download.url)).text(), "preview");

  // A paid narration can use the last credit, leaving no balance to attach it to a project.
  const { productionId, revision } = await gpu.productions.start(audioBrief);
  await gpu.productions.change({ productionId, revision, stage: "script" }, { action: "claim" });
  const account = store.accounts.get(MIA)!;
  account.subscription = {
    plan: "creator", credits: 5, until: Date.now() + 86400000, cancelling: false,
    status: "active", subscriptionId: "sub", customerId: "cust",
  };
  Object.assign(store, {
    async pendingAudio() { return []; },
    async completeAudio() { return true; },
    async refundAudio() { assert.fail("paid audio should remain available"); },
    async chargeAudio(_: string, credits: number) {
      account.subscription!.credits -= credits;
      return "charged";
    },
  });
  const monthly = await call("account_status");
  assert.equal("usdPerHour" in monthly, false);
  assert.deepEqual([monthly.subscription.creditsPerHour["g6.xlarge"], monthly.audioRates.unit, monthly.audioRates.narrationPer600Characters], [60, "credits", 5]);
  const take = await call("production_audio", { productionId, projectId, kind: "narration", text: "Hi", confirmed: true });
  assert.equal(account.subscription.credits, 0);
  assert.match(take.attachmentWarning, /download_file/);
  assert.deepEqual(take.words, [{ w: "Hi", start: 0, end: 0.2 }]);
  const audio = await call("download_file", { key: take.key });
  assert.equal(await (await cloud.storage.s3Fetch(audio.url)).text(), "ID3take");
  await call("project_upload", { ...args, path: "textures/other.png" }, true);
  user = other;
  await call("download_file", { key }, true);
  await call("project_status", { projectId }, true);
  user = null;
  assert.equal((await post("tools/list")).status, 401);
  clock.time += 121000;
  assert.equal((await cloud.storage.s3Fetch(download.url)).ok, false);
});
