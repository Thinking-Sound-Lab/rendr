import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { CLOUD_BLENDER, MACHINES, MAX_VCPUS_PER_CUSTOMER, type MachineType } from "./cloud/catalog.ts";
import { isSafeWebAddress } from "./web-address.ts";

export interface RendrConfig {
  /** rendr's website, which is also the API the command signs in to and calls. https, or http on localhost. */
  apiUrl: string;
  /**
   * rendr's GPU server (packages/server), which starts and meters the customer's GPU machines and holds their files in
   * rendr's AWS account. https, or http on localhost.
   */
  gpuUrl: string;
  /** Blender version installed on the cloud render machines, one of CLOUD_BLENDER. Must match what scenes are saved with. */
  cloudBlenderVersion: string;
  region: string;
  /**
   * For rendr's admin only (`rendr gpu setup` and `remove`, which make rendr's image in rendr's AWS account): the AWS CLI
   * profile to sign in with. Unset uses the AWS default chain. Customers never need one: their GPU work goes through
   * rendr's GPU server.
   */
  awsProfile?: string;
  /**
   * The most vCPUs of machines one render may use at once. Render plans use the smaller of this and rendr's limit per
   * account (MAX_VCPUS_PER_CUSTOMER, `vcpuLimit`), so they never plan more machines than rendr's server starts.
   */
  vcpuQuota: number;
  machine: MachineType;
  /** The GPU machine switches itself off after this many minutes without Blender running… */
  idleStopMinutes: number;
  /** …and after this many hours switched on, whatever it's doing. */
  maxRunHours: number;
  /** System disk of each GPU machine, and so the size of rendr's image. At least the base image's size. */
  diskGb: number;
}

export const DEFAULT_CONFIG: RendrConfig = {
  // The build sets rendr's address (scripts/build.ts); run from the repo, it's the site on this computer (pnpm site).
  apiUrl: process.env.RENDR_DEFAULT_API_URL || "http://localhost:3000",
  // Likewise the GPU server's address; from the repo, the server on this computer (pnpm server).
  gpuUrl: process.env.RENDR_DEFAULT_GPU_URL || "http://localhost:8080",
  cloudBlenderVersion: "5.2.2",
  region: "us-east-1",
  vcpuQuota: MAX_VCPUS_PER_CUSTOMER,
  machine: "g7e.2xlarge",
  idleStopMinutes: 15,
  maxRunHours: 6,
  diskGb: 75,
};

/** The vCPUs a render plans with: the config's, but never more than rendr's server runs for one account. */
export function vcpuLimit(config: Pick<RendrConfig, "vcpuQuota">): number {
  return Math.min(config.vcpuQuota, MAX_VCPUS_PER_CUSTOMER);
}

/** Per-user settings, so the CLI, the MCP server and the app agree however they were started. */
export const CONFIG_FILE = join(homedir(), ".rendr", "config.json");

type Check = (value: unknown) => boolean;

const isText: Check = (value) => typeof value === "string" && value.length > 0;
const isCount: Check = (value) => Number.isInteger(value) && (value as number) > 0;

const SETTINGS: Record<keyof RendrConfig, Check> = {
  apiUrl: isSafeWebAddress,
  gpuUrl: isSafeWebAddress,
  cloudBlenderVersion: (value) => typeof value === "string" && Object.hasOwn(CLOUD_BLENDER, value),
  region: isText,
  awsProfile: isText,
  vcpuQuota: isCount,
  machine: (value) => typeof value === "string" && Object.hasOwn(MACHINES, value),
  idleStopMinutes: isCount,
  maxRunHours: isCount,
  diskGb: isCount,
};

/** DEFAULT_CONFIG, then ~/.rendr/config.json, then the RENDR_API_URL, RENDR_GPU_URL, RENDR_AWS_PROFILE and RENDR_AWS_REGION variables. */
export function loadConfig(file = CONFIG_FILE, env: NodeJS.ProcessEnv = process.env): RendrConfig {
  const config: RendrConfig = { ...DEFAULT_CONFIG, ...readConfigFile(file) };
  if (env.RENDR_API_URL) {
    if (!isSafeWebAddress(env.RENDR_API_URL)) {
      throw new Error(`RENDR_API_URL must be an https address, like https://rendr.example (http only for localhost): ${env.RENDR_API_URL}`);
    }
    config.apiUrl = env.RENDR_API_URL;
  }
  if (env.RENDR_GPU_URL) {
    if (!isSafeWebAddress(env.RENDR_GPU_URL)) {
      throw new Error(`RENDR_GPU_URL must be an https address, like https://gpu.rendr.example (http only for localhost): ${env.RENDR_GPU_URL}`);
    }
    config.gpuUrl = env.RENDR_GPU_URL;
  }
  if (env.RENDR_AWS_PROFILE) config.awsProfile = env.RENDR_AWS_PROFILE;
  if (env.RENDR_AWS_REGION) config.region = env.RENDR_AWS_REGION;
  return config;
}

function readConfigFile(file: string): Partial<RendrConfig> {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }

  let settings: unknown;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} isn't valid JSON: ${(error as Error).message}`);
  }
  if (typeof settings !== "object" || settings === null || Array.isArray(settings)) {
    throw new Error(`${file} must hold a JSON object, like {"awsProfile": "my-profile"}`);
  }
  for (const [key, value] of Object.entries(settings)) {
    const check = SETTINGS[key as keyof RendrConfig];
    if (!check) throw new Error(`${file}: unknown setting "${key}". Known: ${Object.keys(SETTINGS).join(", ")}`);
    if (!check(value)) throw new Error(`${file}: "${key}" has an invalid value: ${JSON.stringify(value)}`);
  }
  return settings as Partial<RendrConfig>;
}
