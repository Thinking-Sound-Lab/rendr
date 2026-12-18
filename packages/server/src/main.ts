import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { createClient } from "@supabase/supabase-js";
import { analyticsFromEnv, noAnalytics, setCoreDir, SupabaseAccountStore, systemClock, type Analytics } from "@rendr/core";

import { awsCloud } from "./aws-cloud.ts";
import { METER_MS } from "./meter.ts";
import { createGpuServer } from "./server.ts";
import { loadSettings } from "./settings.ts";

/*
 * rendr's GPU server as a process: the HTTP listener, and the loops that meter machines (every minute), prune alarms and MCP connections
 * (every 10 minutes) and recount customers' storage (every hour). packages/infra runs two of these on ECS Fargate; each
 * runs the loops, which is safe: charging only moves forward (charge_machine).
 */

const PRUNE_MS = 10 * 60_000;
const RECOUNT_MS = 60 * 60_000;
const MAX_BODY_BYTES = 8 * 1024 * 1024;

if (import.meta.url.endsWith("/server.mjs")) setCoreDir(import.meta.dirname + "/runtime");
const settings = loadSettings();
const db = createClient(settings.supabaseUrl, settings.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const cloud = awsCloud(settings);
const store = new SupabaseAccountStore(db);
// PostHog, when POSTHOG_API_KEY is set (POSTHOG_HOST for its EU region); otherwise no usage events are sent.
let analytics: Analytics;
try {
  analytics = analyticsFromEnv({ POSTHOG_API_KEY: settings.posthogApiKey, POSTHOG_HOST: settings.posthogHost });
} catch (error) {
  // A bad POSTHOG_HOST turns analytics off, never the server.
  console.error("rendr: analytics is off", error);
  analytics = noAnalytics;
}
const server = createGpuServer({ store, cloud, clock: systemClock, settings, analytics });

/** Node's request as a fetch Request, body capped (the routes take JSON only). */
async function toRequest(incoming: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error("too big");
    chunks.push(chunk as Buffer);
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (typeof value === "string") headers.set(name, value);
    else if (Array.isArray(value)) for (const one of value) headers.append(name, one);
  }
  const method = incoming.method ?? "GET";
  return new Request(new URL(incoming.url ?? "/", settings.publicUrl), { method, headers, body: method === "GET" || method === "HEAD" ? undefined : Buffer.concat(chunks) });
}

async function respond(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
  let response: Response;
  try {
    response = await server.handle(await toRequest(incoming));
  } catch {
    response = Response.json({ error: "That request is too big.", code: "invalid" }, { status: 400 });
  }
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}

/** Runs `step` every `ms`, never two at once, logging failures and carrying on. */
function every(ms: number, name: string, step: () => Promise<unknown>): void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await step();
    } catch (error) {
      console.error(`rendr: ${name} failed`, error);
    } finally {
      running = false;
    }
  };
  setInterval(tick, ms).unref();
  void tick();
}

const listener = createServer((incoming, outgoing) => void respond(incoming, outgoing));
// Longer than the ALB's idle timeout, so the load balancer, not Node, closes idle connections.
listener.keepAliveTimeout = 125_000;
listener.headersTimeout = 126_000;
listener.listen(settings.port, () => console.log(`rendr: GPU server ${settings.version} on :${settings.port}`));

every(METER_MS, "metering", async () => {
  const report = await server.meter.once();
  if (report.ended || report.adopted || report.switchedOff || report.failed) console.log("rendr: metered", JSON.stringify(report));
});
every(METER_MS, "reconciling interrupted audio", () => server.audio.recover());
every(PRUNE_MS, "pruning alarms", () => cloud.alarm.prune());
every(PRUNE_MS, "pruning MCP connections", () => store.pruneMcpConnections());
every(RECOUNT_MS, "recounting storage", () => server.storage.recountTouched());

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    listener.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
