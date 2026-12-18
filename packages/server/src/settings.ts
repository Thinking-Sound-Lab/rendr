import { NARRATORS, type Narrator } from "@rendr/core";

import type { ElevenLabsConfig } from "./elevenlabs.ts";

/*
 * The GPU server's settings, from its environment. packages/infra sets them on the ECS task; `pnpm server` reads them
 * from packages/server/.env or the shell. Everything has a default except what can't be guessed.
 */

export interface ServerSettings {
  elevenLabs?: ElevenLabsConfig;
  audioDailyLimit?: number;
  /** AWS region of rendr's machines and bucket. RENDR_REGION */
  region: string;
  /** rendr's data bucket, made by packages/infra: rendr-data-<account>-<region>. RENDR_DATA_BUCKET */
  bucket: string;
  /** The role machines' storage credentials are made from (see packages/infra). RENDR_MACHINE_ROLE_ARN */
  machineRoleArn: string;
  /** This server's own https address, which machines ask for credentials. RENDR_PUBLIC_URL */
  publicUrl: string;
  /** The website, for links in messages (top up at <site>/dashboard). RENDR_SITE_URL */
  siteUrl: string;
  /** Supabase, rendr's database. SUPABASE_URL, SUPABASE_SECRET_KEY */
  supabaseUrl: string;
  supabaseSecretKey: string;
  /** Machines' tokens are an HMAC of their launch id with this (machine-tokens.ts). RENDR_MACHINE_TOKEN_SECRET */
  machineTokenSecret: string;
  /** The most vCPUs one customer's machines may have on at once. RENDR_MAX_VCPUS_PER_CUSTOMER, default 32 for four Studio GPUs. SQL caps prepaid accounts at 16. */
  maxVcpusPerCustomer: number;
  /** rendr switches off any machine on this long (plus 15 minutes' grace). RENDR_MAX_RUN_HOURS, default 6 */
  maxRunHours: number;
  /** Machines' idle timer, for their backstop alarm. RENDR_IDLE_STOP_MINUTES, default 15 */
  idleStopMinutes: number;
  /** What one customer may keep in storage. RENDR_STORAGE_QUOTA_GB, default 100 */
  storageQuotaBytes: number;
  /** What one customer may download in a day. RENDR_DOWNLOAD_GB_PER_DAY, default 50 */
  downloadBytesPerDay: number;
  /** HTTP port. PORT, default 8080 */
  port: number;
  /** The release this server is (the vX.Y.Z tag without the v), set by the deploy. RENDR_VERSION, default "dev" */
  version: string;
  /** PostHog's project API key (phc_…) for usage analytics; unset sends none. POSTHOG_API_KEY */
  posthogApiKey?: string;
  /** PostHog's ingestion address, https://us.i.posthog.com unless set (https://eu.i.posthog.com for its EU region). POSTHOG_HOST */
  posthogHost?: string;
}

const GB = 1024 ** 3;

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} isn't set. packages/infra sets it on the server; for \`pnpm server\`, set it in the shell.`);
  return value;
}

function secret(value: string): string {
  if (value.length < 32) throw new Error("RENDR_MACHINE_TOKEN_SECRET must be at least 32 characters.");
  return value;
}

function number(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const text = env[name];
  if (text === undefined || text === "") return fallback;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number, not ${JSON.stringify(text)}`);
  return value;
}

function elevenLabsSettings(env: NodeJS.ProcessEnv): ElevenLabsConfig | undefined {
  // Read the whole secret so deployments with the original two fields still work.
  // Do not include JSON parse errors or untrusted field values in startup logs.
  let data: unknown;
  try {
    data = env.RENDR_ELEVENLABS_CONFIG ? JSON.parse(env.RENDR_ELEVENLABS_CONFIG) : {
      apiKey: env.ELEVENLABS_API_KEY, voiceId: env.RENDR_ELEVENLABS_VOICE_ID,
      voices: env.RENDR_ELEVENLABS_VOICES?.trim() ? JSON.parse(env.RENDR_ELEVENLABS_VOICES) : undefined,
    };
  } catch {
    throw new Error("The ElevenLabs configuration and voice map must be valid JSON objects.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid ElevenLabs configuration.");
  const raw = data as Record<string, unknown>;
  const apiKey = typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
  const voiceId = typeof raw.voiceId === "string" ? raw.voiceId.trim() : "";
  const validId = (id: unknown): id is string => typeof id === "string" && id !== "disabled" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
  if (!apiKey || apiKey === "disabled" || !validId(voiceId)) return undefined;
  if (raw.voices === undefined) return { apiKey, voiceId };
  if (!raw.voices || typeof raw.voices !== "object" || Array.isArray(raw.voices)) throw new Error("Expected a Rendr voice map.");
  const voices: Partial<Record<Narrator, string>> = {};
  const used = new Set<string>();
  for (const [style, id] of Object.entries(raw.voices)) {
    if (!Object.hasOwn(NARRATORS, style) || !validId(id) || used.has(id)) {
      throw new Error("Each configured Rendr narrator needs a supported style and a distinct voice ID.");
    }
    voices[style as Narrator] = id;
    used.add(id);
  }
  return { apiKey, voiceId, voices };
}

export function loadSettings(env: NodeJS.ProcessEnv = process.env): ServerSettings {
  const audioDailyLimit = number(env, "RENDR_AUDIO_DAILY_LIMIT", 10);
  if (!Number.isSafeInteger(audioDailyLimit)) throw new Error("RENDR_AUDIO_DAILY_LIMIT must be a whole number.");
  return {
    elevenLabs: elevenLabsSettings(env),
    audioDailyLimit,
    region: env.RENDR_REGION || "us-east-1",
    bucket: required(env, "RENDR_DATA_BUCKET"),
    machineRoleArn: required(env, "RENDR_MACHINE_ROLE_ARN"),
    publicUrl: required(env, "RENDR_PUBLIC_URL").replace(/\/$/, ""),
    siteUrl: required(env, "RENDR_SITE_URL").replace(/\/$/, ""),
    supabaseUrl: required(env, "SUPABASE_URL"),
    supabaseSecretKey: required(env, "SUPABASE_SECRET_KEY"),
    machineTokenSecret: secret(required(env, "RENDR_MACHINE_TOKEN_SECRET")),
    maxVcpusPerCustomer: number(env, "RENDR_MAX_VCPUS_PER_CUSTOMER", 32),
    maxRunHours: number(env, "RENDR_MAX_RUN_HOURS", 6),
    idleStopMinutes: number(env, "RENDR_IDLE_STOP_MINUTES", 15),
    storageQuotaBytes: number(env, "RENDR_STORAGE_QUOTA_GB", 100) * GB,
    downloadBytesPerDay: number(env, "RENDR_DOWNLOAD_GB_PER_DAY", 50) * GB,
    port: number(env, "PORT", 8080),
    version: env.RENDR_VERSION || "dev",
    posthogApiKey: env.POSTHOG_API_KEY || undefined,
    posthogHost: env.POSTHOG_HOST || undefined,
  };
}
