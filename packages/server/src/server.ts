import { mcpChallenge, sha256 } from "@rendr/core/account";
import { remoteMcp } from "@rendr/mcp/remote";
import {
  ApiKeys,
  createGpu,
  DEFAULT_CONFIG,
  CloudError,
  checkClientVersion,
  CLIENT_HEADER,
  cleanName,
  GPU_PATHS,
  machineSpec,
  parseClient,
  MACHINE_CREDENTIALS_PATH,
  VERSION_HEADER,
  type AccountStore,
  type Analytics,
  type ApiKey,
  type ClientInfo,
  type Clock,
  type LaunchRequest,
  type MachineStore,
} from "@rendr/core";

import { ManagedAudio } from "./audio.ts";
import type { ServerCloud } from "./cloud.ts";
import { MachineCredentialService } from "./credentials.ts";
import { InstanceSnapshot } from "./instances.ts";
import { CustomerMachines } from "./machines.ts";
import { GPUS_UPDATING, Refusal } from "./messages.ts";
import { Meter } from "./meter.ts";
import type { ServerSettings } from "./settings.ts";
import { CustomerStorage } from "./storage.ts";
import { Usage } from "./usage.ts";

/*
 * rendr's GPU server: the one place customers' GPU work touches AWS. The rendr command, the MCP server and the app call
 * it with the customer's rendr key (core's cloud/rendr adapters); each machine's storage proxy calls it with its
 * machine token. Every route is a POST of JSON answering JSON, and every error is `{ error, code }` with a CloudError
 * code, which clients turn back into the CloudError (protocol.ts in core).
 */

/** Requests carry JSON only; bodies go straight to S3. */
const MAX_BODY_BYTES = 8 * 1024 * 1024;
/** How long an API key, once checked against the database, is trusted without asking again. */
const KEY_CACHE_MS = 30_000;
/**
 * Requests one key may make: this many a second on average, with bursts up to REQUEST_BURST. A status call bringing
 * down many small frames makes one request per file, a few at once, so this leaves room for that; a client refused
 * with "busy" waits and tries again (GpuApi).
 */
const REQUESTS_PER_SECOND = 100;
const REQUEST_BURST = 300;
/** Files the server reads itself (records, scripts); anything bigger is downloaded. */
export const MAX_READ_BYTES = 8 * 1024 * 1024;

export type GpuServerSettings = Pick<
  ServerSettings,
  | "elevenLabs"
  | "audioDailyLimit"
  | "publicUrl"
  | "siteUrl"
  | "machineTokenSecret"
  | "maxVcpusPerCustomer"
  | "maxRunHours"
  | "idleStopMinutes"
  | "storageQuotaBytes"
  | "downloadBytesPerDay"
  | "bucket"
  | "region"
  | "version"
>;

export interface GpuServerDeps {
  audioFetch?: typeof fetch;
  store: AccountStore & MachineStore & {
    mcpConnection?(hash: string, resource: string): Promise<{ userId: string; clientName: string } | null>;
  };
  cloud: ServerCloud;
  clock: Clock;
  settings: GpuServerSettings;
  /** Problems a person at rendr should see. */
  log?: (message: string, error?: unknown) => void;
  /** Where usage events go (PostHog); none by default. */
  analytics?: Analytics;
}

export interface GpuServer {
  handle(request: Request): Promise<Response>;
  audio: ManagedAudio;
  meter: Meter;
  storage: CustomerStorage;
  machines: CustomerMachines;
}

export function createGpuServer(deps: GpuServerDeps): GpuServer {
  const { store, cloud, clock, settings } = deps;
  const log = deps.log ?? ((message: string, error?: unknown) => console.error(message, error ?? ""));
  const keys = new ApiKeys({ store, clock });
  const instances = new InstanceSnapshot(() => cloud.instances(), clock);
  const storage = new CustomerStorage({ backend: cloud.storage, store, clock, limits: settings });
  const usage = new Usage({ analytics: deps.analytics, clock });
  const audio = new ManagedAudio({
    config: settings.elevenLabs, dailyLimit: settings.audioDailyLimit ?? 10, fetch: deps.audioFetch ?? fetch,
    store, storage: cloud.storage, clock, log,
    recovered: (uid, ref, at, kind) => usage.audio(uid, { kind }, { surface: "unknown", agent: "unknown" }, ref, at),
  });
  const machines = new CustomerMachines({ cloud, store, instances, clock, settings });
  const credentials = new MachineCredentialService({ cloud, store, instances, clock, settings });
  const meter = new Meter({
    cloud, store, instances, clock, maxRunHours: settings.maxRunHours, log,
    ended: (row, reason, at) => usage.machineStopped(row, reason, at),
  });
  /** The agent each remote MCP connection (its token's SHA-256) named in its handshake, on this task. */
  const mcpAgents = new Map<string, string>();
  const authenticated = new Map<string, { key: ApiKey; at: number }>();
  /** Each key's request allowance: tokens left, refilled at REQUESTS_PER_SECOND up to REQUEST_BURST. */
  const allowance = new Map<string, { tokens: number; at: number }>();

  /** The customer behind the request's key: checked against the database at most every 30 s. */
  async function customer(authorization: string | null): Promise<string> {
    const header = authorization ?? "";
    const cached = authenticated.get(header);
    let key = cached && clock.now() - cached.at < KEY_CACHE_MS ? cached.key : undefined;
    if (!key) {
      key = await keys.authenticate(authorization);
      if (!key) throw new Refusal("sign-in", "This rendr command isn't signed in, or its sign-in was revoked. Run `rendr login`.");
      if (authenticated.size > 10_000) authenticated.clear();
      authenticated.set(header, { key, at: clock.now() });
    }
    limit(key.id);
    return key.userId;
  }

  function limit(id: string) {
    const now = clock.now();
    let left = allowance.get(id);
    if (!left) {
      if (allowance.size > 10_000) allowance.clear();
      left = { tokens: REQUEST_BURST, at: now };
      allowance.set(id, left);
    }
    left.tokens = Math.min(REQUEST_BURST, left.tokens + ((now - left.at) / 1000) * REQUESTS_PER_SECOND);
    left.at = now;
    // Refused before the request does anything, so it's always safe to send again.
    if (left.tokens < 1) throw new CloudError("busy", "That's a lot of requests at once. Slow down and try again.");
    left.tokens -= 1;
  }

  async function route(path: string, request: Request, body: Record<string, unknown>): Promise<unknown> {
    if (path === MACHINE_CREDENTIALS_PATH) return credentials.issue(request.headers.get("authorization"));
    const refusal = checkClientVersion(request.headers.get(VERSION_HEADER));
    if (refusal) throw new CloudError("outdated", (refusal.body as { error: string }).error);
    const uid = await customer(request.headers.get("authorization"));
    const client = parseClient(request.headers.get(CLIENT_HEADER));
    usage.active(uid, client, request.headers.get(VERSION_HEADER));
    return customerRoute(uid, path, body, client);
  }

  async function customerRoute(uid: string, path: string, body: Record<string, unknown>, client: ClientInfo): Promise<unknown> {
    const key = () => text(body, "key");
    switch (path) {
      case GPU_PATHS.voices:
        return audio.voices();
      case GPU_PATHS.audio: {
        return audio.generate(uid, body, (ref, at) => usage.audio(uid, body, client, ref, at));
      }
      case GPU_PATHS.prepare:
        return storage.prepare(uid);
      case GPU_PATHS.read:
        return storage.read(uid, key());
      case GPU_PATHS.write:
        await storage.write(uid, key(), text(body, "text"));
        return {};
      case GPU_PATHS.writeIf:
        return storage.writeIf(uid, key(), text(body, "text"), optionalText(body, "version"));
      case GPU_PATHS.list:
        return storage.list(uid, text(body, "prefix"));
      case GPU_PATHS.remove:
        await storage.remove(uid, texts(body, "keys"));
        return {};
      case GPU_PATHS.uploadWhole:
        return storage.uploadWhole(uid, key(), count(body, "size"));
      case GPU_PATHS.uploadUnfinished:
        return storage.unfinished(uid, key());
      case GPU_PATHS.uploadStart:
        return storage.uploadStart(uid, key(), count(body, "size"));
      case GPU_PATHS.uploadPart:
        return storage.uploadPart(uid, key(), count(body, "size"), text(body, "uploadId"), count(body, "number"), count(body, "partSize"), text(body, "sha256"));
      case GPU_PATHS.uploadComplete:
        await storage.uploadComplete(uid, key(), count(body, "size"), text(body, "uploadId"), parts(body));
        return {};
      case GPU_PATHS.download:
        return storage.download(uid, key(), typeof body.offset === "number" ? body.offset : 0);
      case GPU_PATHS.machines:
        return { machines: await machines.list(uid, kind(body), optionalText(body, "jobId")) };
      case GPU_PATHS.launch: {
        const started = await machines.launch(uid, { ...(body as unknown as LaunchRequest), kind: kind(body) });
        const type = String(body.machineType);
        usage.machineStarted(uid, String(body.launchId), machineSpec(type)?.instanceType ?? type, kind(body), client);
        return started;
      }
      case GPU_PATHS.terminate:
        await machines.remove(uid, kind(body), text(body, "id"));
        return {};
      case GPU_PATHS.images:
        return { images: await machines.images() };
      case GPU_PATHS.placements:
        return { placements: await machines.placements(text(body, "machineType")) };
      case GPU_PATHS.firewall:
        return machines.firewall(text(body, "networkId"));
      case GPU_PATHS.setup:
        return machines.setup();
      default:
        throw new CloudError("not-found", `rendr's GPU server has no ${path}.`);
    }
  }

  async function mcp(request: Request) {
    const issuer = settings.siteUrl;
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== issuer) return new Response(null, { status: 403 });
    const token = request.headers.get("authorization")?.match(/^Bearer (rma_[\w-]{43})$/i)?.[1];
    const tokenHash = token ? sha256(token) : undefined;
    const connection = tokenHash ? await store.mcpConnection?.(tokenHash, issuer + "/mcp") : null;
    if (!tokenHash || !connection) return mcpChallenge(issuer);
    const uid = connection.userId;
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    limit("mcp:" + uid);
    const client = await mcpClient(uid, tokenHash, connection.clientName, request);
    // Reuse the normal customer routes for all machine and storage decisions.
    // The identity is a closure, never a header, JSON argument or shared CLI key.
    const local: typeof fetch = async (input, init) => {
      const call = new Request(input, init);
      const url = new URL(call.url);
      if (url.origin !== "https://internal.invalid" || !url.pathname.startsWith("/v1/")) throw new Error("Unexpected GPU route");
      try {
        return Response.json((await customerRoute(uid, url.pathname, await readBody(call), client)) ?? {});
      } catch (error) {
        return failure(error, log);
      }
    };
    return remoteMcp(request, {
      version: settings.version, billingUrl: issuer + "/dashboard?tab=billing",
      account: () => store.account(uid),
      gpu: (machine = "g6.xlarge") => createGpu({
        ...DEFAULT_CONFIG, gpuUrl: "https://internal.invalid", machine,
        idleStopMinutes: settings.idleStopMinutes, maxRunHours: settings.maxRunHours,
      }, { account: { withKey: call => call("internal") }, fetch: local }),
      audio: async input => {
        return audio.generate(uid, input, (ref, at) => usage.audio(uid, input, client, ref, at));
      },
      voices: () => audio.voices(),
      save: (key, bytes) => storage.writeBytes(uid, key, bytes),
      download: async key => {
        const result = await storage.download(uid, key, 0);
        if (!result.found || !result.request) throw new CloudError("not-found", "No such output in this account.");
        return result.request.url;
      },
    });
  }

  /**
   * Who is on the other end of a remote MCP request: the agent the connection named in its handshake (clientInfo), kept
   * for its requests after it, or else the name its client registered with, which every task can read. Counts the
   * customer active and records tools called. Never refuses a request.
   */
  async function mcpClient(uid: string, connection: string, registered: string, request: Request): Promise<ClientInfo> {
    let messages: unknown[] = [];
    try {
      const parsed: unknown = JSON.parse(await request.clone().text());
      messages = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      // Not JSON: the MCP transport answers it.
    }
    const calls: string[] = [];
    for (const message of messages) {
      const { method, params } = (message ?? {}) as { method?: unknown; params?: { name?: unknown; clientInfo?: { name?: unknown } } };
      if (method === "initialize") {
        const name = cleanName(typeof params?.clientInfo?.name === "string" ? params.clientInfo.name : undefined);
        if (name) {
          if (mcpAgents.size > 10_000) mcpAgents.clear();
          mcpAgents.set(connection, name);
        }
      }
      if (method === "tools/call" && typeof params?.name === "string") calls.push(cleanName(params.name) ?? "unknown");
    }
    const client: ClientInfo = { surface: "remote-mcp", agent: mcpAgents.get(connection) ?? cleanName(registered) ?? "unknown" };
    usage.active(uid, client, settings.version);
    for (const tool of calls) usage.mcpTool(uid, tool, client);
    return client;
  }

  async function handle(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    // Says which release answered: the load balancer checks only that it's 200.
    if (path === GPU_PATHS.health && request.method === "GET") return new Response(`ok ${settings.version}`);
    try {
      if (path === "/mcp") return await mcp(request);
      if (request.method !== "POST") throw new CloudError("not-found", `rendr's GPU server takes POSTs, not ${request.method}.`);
      return Response.json((await route(path, request, await readBody(request))) ?? {}, { headers: { "cache-control": "no-store" } });
    } catch (error) {
      return failure(error, log);
    }
  }

  return { handle, meter, storage, machines, audio };
}

const STATUS: Partial<Record<string, number>> = {
  "sign-in": 401,
  balance: 402,
  permission: 403,
  "not-found": 404,
  outdated: 426,
  busy: 429,
  quota: 429,
  "storage-quota": 429,
  invalid: 400,
  "no-capacity": 503,
  "not-set-up": 503,
  "setup-incomplete": 503,
};

/** A CloudError as JSON. AWS's own errors about rendr's login become a plain server error: customers can't fix those. */
function failure(error: unknown, log: (message: string, error?: unknown) => void): Response {
  if (error instanceof CloudError && error.code !== "sign-in" && error.code !== "permission" && error.code !== "server") {
    const message = error.code === "not-set-up" || error.code === "setup-incomplete" ? GPUS_UPDATING : error.message;
    return Response.json({ error: message, code: error.code }, { status: STATUS[error.code] ?? 409 });
  }
  if (error instanceof Refusal) return Response.json({ error: error.message, code: error.code }, { status: STATUS[error.code] ?? 403 });
  log("rendr: the GPU server failed a request", error);
  return Response.json({ error: "rendr's GPU server had a problem. Try again in a minute.", code: "server" }, { status: 500 });
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) throw new CloudError("invalid", "That request is too big.");
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) throw new CloudError("invalid", "That request is too big.");
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new CloudError("invalid", "Send JSON.");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new CloudError("invalid", "Send a JSON object.");
  return value as Record<string, unknown>;
}

function text(body: Record<string, unknown>, name: string): string {
  const value = body[name];
  if (typeof value !== "string") throw new CloudError("invalid", `Send ${name}.`);
  return value;
}

function optionalText(body: Record<string, unknown>, name: string): string | undefined {
  return body[name] === undefined || body[name] === null ? undefined : text(body, name);
}

function texts(body: Record<string, unknown>, name: string): string[] {
  const value = body[name];
  if (!Array.isArray(value) || value.length > 1000 || !value.every((item) => typeof item === "string")) throw new CloudError("invalid", `Send ${name}, up to 1,000.`);
  return value as string[];
}

function count(body: Record<string, unknown>, name: string): number {
  const value = body[name];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new CloudError("invalid", `Send ${name}.`);
  return value;
}

function kind(body: Record<string, unknown>): "job" | "gpu" {
  if (body.kind !== "job" && body.kind !== "gpu") throw new CloudError("invalid", 'Send kind: "job" or "gpu".');
  return body.kind;
}

function parts(body: Record<string, unknown>): { number: number; etag: string; sha256: string }[] {
  const value = body.parts;
  if (!Array.isArray(value) || value.length > 10_000) throw new CloudError("invalid", "Send parts.");
  return value.map((part: unknown) => {
    if (typeof part !== "object" || part === null || Array.isArray(part)) throw new CloudError("invalid", "Send parts as { number, etag, sha256 }.");
    const fields = part as Record<string, unknown>;
    return { number: count(fields, "number"), etag: text(fields, "etag"), sha256: text(fields, "sha256") };
  });
}
