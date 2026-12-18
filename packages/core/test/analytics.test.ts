import assert from "node:assert/strict";
import { test } from "node:test";

import { analyticsFromEnv, clientHeader, detectAgent, eventId, noAnalytics, parseClient, PostHogAnalytics } from "../src/analytics/index.ts";

test("PostHog gets the event, the customer's id and their person properties, from rendr's servers only", async () => {
  const sent: { url: string; body: any }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response("{}", { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  const analytics = new PostHogAnalytics({ apiKey: "phc_test", host: "https://eu.i.posthog.com/", fetch });
  await analytics.capture({ event: "user signed up", userId: "u-1", properties: { method: "google" }, set: { email: "a@b.c" }, setOnce: { signed_up_at: "x" }, id: eventId("a"), at: 0 });
  assert.equal(sent[0]!.url, "https://eu.i.posthog.com/i/v0/e/");
  assert.deepEqual(sent[0]!.body, {
    api_key: "phc_test",
    event: "user signed up",
    distinct_id: "u-1",
    properties: { method: "google", $lib: "rendr-server", $set: { email: "a@b.c" }, $set_once: { signed_up_at: "x" } },
    timestamp: "1970-01-01T00:00:00.000Z",
    uuid: eventId("a"),
  });
});

test("a failed or refused send is logged, never thrown", async () => {
  const logged: string[] = [];
  const down = new PostHogAnalytics({ apiKey: "phc_test", fetch: (async () => { throw new Error("offline"); }) as unknown as typeof fetch, log: (m) => logged.push(m) });
  await down.capture({ event: "x", userId: "u" });
  const refused = new PostHogAnalytics({ apiKey: "phc_test", fetch: (async () => new Response("", { status: 401 })) as unknown as typeof fetch, log: (m) => logged.push(m) });
  await refused.capture({ event: "x", userId: "u" });
  assert.equal(logged.length, 2);
});

test("event ids are stable UUIDs, so a retried start or a redelivered webhook counts once", () => {
  assert.equal(eventId("machine started", "l-1"), eventId("machine started", "l-1"));
  assert.notEqual(eventId("machine started", "l-1"), eventId("machine started", "l-2"));
  assert.match(eventId("x"), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("without a key nothing is sent; the host must be https", () => {
  assert.equal(analyticsFromEnv({}), noAnalytics);
  assert.ok(analyticsFromEnv({ POSTHOG_API_KEY: "phc_x" }) instanceof PostHogAnalytics);
  assert.throws(() => analyticsFromEnv({ POSTHOG_API_KEY: "phc_x", POSTHOG_HOST: "http://us.i.posthog.com" }));
});

test("the client header names the surface and the agent driving it", () => {
  assert.equal(detectAgent({}), "none");
  assert.equal(detectAgent({ CLAUDECODE: "1" }), "claude-code");
  assert.equal(detectAgent({ CODEX_SANDBOX: "seatbelt" }), "codex");
  assert.equal(detectAgent({ RENDR_AGENT: "Claude AI", CLAUDECODE: "1" }), "claude-ai", "the MCP handshake's name wins");
  assert.equal(clientHeader({ CLAUDECODE: "1" }), "cli; agent=claude-code");
  assert.equal(clientHeader({ RENDR_SURFACE: "mcp", RENDR_AGENT: "codex-mcp-client" }), "mcp; agent=codex-mcp-client");
  assert.equal(clientHeader({ RENDR_SURFACE: "nonsense" }), "cli; agent=none");
  assert.deepEqual(parseClient("app; agent=claude-code"), { surface: "app", agent: "claude-code" });
  assert.deepEqual(parseClient(null), { surface: "unknown", agent: "unknown" });
  assert.deepEqual(parseClient("<script>"), { surface: "unknown", agent: "unknown" });
});
