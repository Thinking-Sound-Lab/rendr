import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ANIMATION_RESOURCES, Productions, readGuide, type ProjectRun } from "@rendr/core";

import { FakeStorage } from "../../core/test/cloud/fakes.ts";
import { registerAudioTool } from "../src/tools/audio.ts";
import { registerProductionTools } from "../src/tools/production.ts";
import { projectResult } from "../src/tools/project.ts";

test("MCP clients must finish and review the active assignment before claiming another", async (t) => {
  const store = new FakeStorage();
  const server = new McpServer({ name: "rendr", version: "0" });
  registerProductionTools(server, () => new Productions(store));
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "director", version: "0" });
  await client.connect(b);
  t.after(() => client.close());
  const call = async (name: string, args: Record<string, unknown>, fails = false) => {
    const response = await client.callTool({ name, arguments: args });
    const message = (response.content as { text: string }[])[0]!.text;
    assert.equal(response.isError === true, fails, message);
    return fails ? undefined : JSON.parse(message);
  };
  const brief = { prompt: "A clock ticks", humans: false, narration: false, sound: false };
  const { productionId } = await call("production_start", brief);
  const step = (revision: number, decision: object, fails = false) =>
    call("production_step", { productionId, stage: "script", revision, decision }, fails);
  const { claim } = await step(0, { action: "claim" });
  await step(1, { action: "claim" }, true);
  await step(1, { action: "approve" }, true);
  await step(1, { action: "submit", claim, result: "10 seconds" }, true);
  await step(1, { action: "submit", claim, result: "10 seconds", artifact: "script.md" });
  assert.equal((await call("production_status", { productionId })).phase, "review");
  assert.equal((await step(2, { action: "approve" })).next.stage, "storyboard");
  assert.equal((await call("production_status", { productionId, stage: "script" })).handoff.artifact, "script.md");
  assert.equal((await call("production_status", {}))[0].productionId, productionId);

  const start = await call("production_start", brief);
  assert.equal(start.next.department, "director");
  const direct = (revision: number, decision: object) => call("production_step", {
    productionId: start.productionId, revision, stage: start.next.stage, decision,
  });
  const group = await direct(0, { action: "claim" });
  const handoffs = [
    { stage: "script", result: "10 seconds", artifact: "script.md" },
    { stage: "storyboard", result: "two shots", artifact: "board.md", shots: 2 },
  ];
  const submitted = await direct(1, { action: "submit_group", claim: group.claim, handoffs });
  assert.deepEqual(submitted.pendingCheckpoints, handoffs);
  const art = await direct(2, { action: "approve" });
  assert.equal(art.next.department, "art");
  assert.equal(art.next.reviewAt, "environment");
});

test("rendr mcp serves both guides and coordination and audio with GPU starts disabled", async (t) => {
  const client = new Client({ name: "test", version: "0" });
  const entry = join(import.meta.dirname, "../../cli/src/main.ts");
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [entry, "mcp", "--no-gpu-start"],
  }));
  t.after(() => client.close());
  const names = (await client.listTools()).tools.map((tool) => tool.name);
  for (const name of ["rendr_guide", "production_voices", "production_audio", "production_start", "production_status", "production_step"]) assert.ok(names.includes(name));
  for (const name of ["gpu_start", "project_init", "project_render", "project_exec", "project_preview"]) assert.ok(!names.includes(name));
  for (const mode of ["gpu", "animation"] as const) {
    const result = await client.callTool({ name: "rendr_guide", arguments: { mode } });
    assert.deepEqual(result.content, [{ type: "text", text: readGuide(mode) }]);
  }
  for (const department of ["art", "animation", "post-production"] as const) {
    const result = await client.callTool({ name: "rendr_guide", arguments: { mode: "animation", department } });
    assert.deepEqual(result.content, [{ type: "text", text: readGuide("animation", department) }]);
  }
  for (const resource of ANIMATION_RESOURCES) {
    const result = await client.callTool({ name: "rendr_guide", arguments: { mode: "animation", resource } });
    const body = readGuide("animation", undefined, resource);
    assert.ok(body.length > 0);
    assert.deepEqual(result.content, [{ type: "text", text: body }]);
  }
  for (const args of [
    { mode: "animation", resource: "../package.json" },
    { mode: "animation", resource: "scripts/verify-export.py", department: "art" },
    { mode: "gpu", resource: "references/storytelling.md" },
  ]) {
    const rejected = await client.callTool({ name: "rendr_guide", arguments: args });
    assert.equal(rejected.isError, true);
  }
  const misuse = await client.callTool({ name: "rendr_guide", arguments: { mode: "gpu", department: "art" } });
  assert.equal(misuse.isError, true);
});

test("completed project previews include small PNGs and fall back to text for other files", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "rendr-preview-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const image = join(folder, "preview.png");
  const run: ProjectRun = {
    action: "preview", projectId: "p", runId: "r", name: "Clock", sceneKey: "clock.blend",
    done: true, ok: true, sceneReady: true, image, machinesOn: 0, usdPerHour: 1, idleStopMinutes: 5,
  };
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  await writeFile(image, Buffer.from(png, "base64"));
  const result = await projectResult(run);
  assert.equal(result.content[0]?.type, "text");
  assert.deepEqual(result.content[1], { type: "image", mimeType: "image/png", data: png });
  for (const change of [{ ok: false }, { done: false }, { action: "exec" as const }]) {
    assert.equal((await projectResult({ ...run, ...change })).content.length, 1);
  }
  const link = join(folder, "link.png");
  await symlink(image, link);
  assert.equal((await projectResult({ ...run, image: link })).content.length, 1);
  await writeFile(image, "invalid");
  assert.equal((await projectResult(run)).content.length, 1);
  await writeFile(image, Buffer.concat([Buffer.from(png, "base64"), Buffer.alloc(2 ** 21)]));
  assert.equal((await projectResult(run)).content.length, 1);
});

test("production_audio needs only a Rendr production and the audio brief", async (t) => {
  const server = new McpServer({ name: "rendr", version: "0" });
  const productionId = "prod-" + "a".repeat(32);
  const request = { productionId, kind: "effect", text: "Click", seconds: 1.5 };
  const calls: unknown[] = [];
  const catalog = { defaultVoice: "default" as const, voices: [{ voice: "calm-female" as const, description: "Education" }] };
  registerAudioTool(server, () => ({
    voices: async () => catalog,
    async generate(input) {
      calls.push(input);
      return { productionId, kind: input.kind, file: "effect.mp3", wordsFile: undefined, wordCount: undefined };
    },
  }));
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "director", version: "0" });
  await client.connect(b);
  t.after(() => client.close());
  const tools = (await client.listTools()).tools;
  const tool = tools.find((t) => t.name === "production_audio");
  assert.equal(tools.find((t) => t.name === "production_voices")?.annotations?.readOnlyHint, true);
  const list = await client.callTool({ name: "production_voices", arguments: {} });
  assert.deepEqual(list.content, [{ type: "text", text: JSON.stringify(catalog) }]);
  assert.deepEqual(Object.keys(tool!.inputSchema.properties!).sort(), ["kind", "productionId", "seconds", "text", "voice"]);
  const name = "production_audio";
  const result = await client.callTool({ name, arguments: request });
  assert.match(JSON.stringify(result.content), /effect.mp3/);
  assert.equal((await client.callTool({ name, arguments: { ...request, seconds: 31 } })).isError, true);
  const spoken = { productionId, kind: "narration", text: "Time", voice: "calm-female" };
  await client.callTool({ name, arguments: spoken });
  assert.equal((await client.callTool({ name, arguments: { ...request, voice: "calm-female" } })).isError, true);
  assert.deepEqual(calls, [request, spoken]);
});
