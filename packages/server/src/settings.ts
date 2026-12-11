import { MAX_VCPUS_PER_CUSTOMER } from "@rendr/core";

/*
 * The GPU server's settings, from its environment. packages/infra sets them on the ECS task; `pnpm server` reads them
 * from the shell. Everything has a default except what can't be guessed.
 */

export interface ServerSettings {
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
  /** The most vCPUs one customer's machines may have on at once. RENDR_MAX_VCPUS_PER_CUSTOMER, default core's MAX_VCPUS_PER_CUSTOMER (16), which clients plan with */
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

export function loadSettings(env: NodeJS.ProcessEnv = process.env): ServerSettings {
  return {
    region: env.RENDR_REGION || "us-east-1",
    bucket: required(env, "RENDR_DATA_BUCKET"),
    machineRoleArn: required(env, "RENDR_MACHINE_ROLE_ARN"),
    publicUrl: required(env, "RENDR_PUBLIC_URL").replace(/\/$/, ""),
    siteUrl: required(env, "RENDR_SITE_URL").replace(/\/$/, ""),
    supabaseUrl: required(env, "SUPABASE_URL"),
    supabaseSecretKey: required(env, "SUPABASE_SECRET_KEY"),
    machineTokenSecret: secret(required(env, "RENDR_MACHINE_TOKEN_SECRET")),
    maxVcpusPerCustomer: number(env, "RENDR_MAX_VCPUS_PER_CUSTOMER", MAX_VCPUS_PER_CUSTOMER),
    maxRunHours: number(env, "RENDR_MAX_RUN_HOURS", 6),
    idleStopMinutes: number(env, "RENDR_IDLE_STOP_MINUTES", 15),
    storageQuotaBytes: number(env, "RENDR_STORAGE_QUOTA_GB", 100) * GB,
    downloadBytesPerDay: number(env, "RENDR_DOWNLOAD_GB_PER_DAY", 50) * GB,
    port: number(env, "PORT", 8080),
    version: env.RENDR_VERSION || "dev",
  };
}
