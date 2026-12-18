import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { ApiKeys, CLIENT_HEADER, GPU_PATHS, type AnalyticsEvent } from "@rendr/core";

import { MemoryAccountStore } from "../../core/test/account/fakes.ts";
import { FakeClock } from "../../core/test/cloud/fakes.ts";
import { createGpuServer, type GpuServerSettings } from "../src/server.ts";
import { ACTIVE_EVERY_MS } from "../src/usage.ts";
import { FakeCloud } from "./fakes.ts";

const SETTINGS: GpuServerSettings = {
  publicUrl: "https://gpu.test",
  siteUrl: "https://rendr.test",
  machineTokenSecret: "test-secret-0123456789abcdef0123456789",
  maxVcpusPerCustomer: 8,
  maxRunHours: 6,
  idleStopMinutes: 15,
  storageQuotaBytes: 10_000,
  downloadBytesPerDay: 100_000,
  bucket: "rendr-data-1-us-east-1",
  region: "us-east-1",
  version: "0.1.7",
};
const MIA = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

async function world() {
  const clock = new FakeClock();
  const store = new MemoryAccountStore();
  const cloud = new FakeCloud(clock);
  const events: AnalyticsEvent[] = [];
  const server = createGpuServer({ store, cloud, clock, settings: SETTINGS, log: () => {}, analytics: { capture: async (event) => void events.push(event) } });
  store.accounts.set(MIA, { userId: MIA, email: "mia@example.com", balanceMicros: 50_000_000 });
  const token = (await new ApiKeys({ store, clock }).create(MIA, "rendr on test")).token;
  const call = (path: string, body: unknown, client = "cli; agent=claude-code") =>
    server.handle(new Request(`https://gpu.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}`, [CLIENT_HEADER]: client },
      body: JSON.stringify(body),
    }));
  const named = (event: string) => events.filter((one) => one.event === event);
  return { clock, cloud, server, call, named };
}

test("a customer counts as active once an hour per surface and agent, and their profile says which agent they use", async () => {
  const { clock, call, named } = await world();
  await call(GPU_PATHS.list, { prefix: "projects/" });
  await call(GPU_PATHS.list, { prefix: "projects/" });
  await call(GPU_PATHS.list, { prefix: "projects/" }, "mcp; agent=codex-mcp-client");
  assert.equal(named("client active").length, 2);
  const [first] = named("client active");
  assert.equal(first!.userId, MIA);
  assert.deepEqual(first!.properties, { surface: "cli", agent: "claude-code", uses_agent: true });
  assert.deepEqual(first!.set, { last_surface: "cli", last_agent: "claude-code", uses_agent: true });
  clock.time += ACTIVE_EVERY_MS;
  await call(GPU_PATHS.list, { prefix: "projects/" });
  assert.equal(named("client active").length, 3);
});

test("a machine's start and end are recorded once each, with its type, agent, minutes and cost", async () => {
  const { clock, cloud, server, call, named } = await world();
  const request = { kind: "job", launchId: randomUUID(), machineType: "g6.xlarge", subnetId: "subnet-a", jobId: "p-1", startupScript: "#!/bin/bash\necho hi\n" };
  const { id } = (await (await call(GPU_PATHS.launch, request)).json()) as { id: string };
  await call(GPU_PATHS.launch, request);
  const starts = named("machine started");
  assert.equal(new Set(starts.map((one) => one.id)).size, 1, "a retried start has the same event id");
  assert.equal(starts[0]!.properties!.machine_type, "g6.xlarge");
  assert.equal(starts[0]!.properties!.agent, "claude-code");

  clock.time += 30 * 60_000;
  await server.meter.once();
  await cloud.terminate(id);
  await server.meter.once();
  const [stopped] = named("machine stopped");
  assert.equal(stopped!.properties!.reason, "gone");
  assert.equal(stopped!.properties!.minutes, 30);
  assert.equal(stopped!.properties!.funding, "prepaid");
  assert.equal(stopped!.properties!.cost_usd, 0.7);
});

test("a refused request records nothing but the customer's activity", async () => {
  const { call, named } = await world();
  const response = await call(GPU_PATHS.launch, { kind: "job", launchId: "nope", machineType: "g6.xlarge" });
  assert.equal(response.status, 400);
  assert.equal(named("machine started").length, 0);
});
