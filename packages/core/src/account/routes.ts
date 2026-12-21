import { CloudError } from "../cloud/errors.ts";
import type { ApiError, DeviceStartResponse, DeviceTokenResponse, MeResponse, VersionResponse } from "./api.ts";
import type { ApiKeys } from "./api-keys.ts";
import type { DeviceLogins } from "./device-login.ts";
import { hasSkills } from "./skills.ts";
import { audioRates, canStart, publicPlan } from "./subscriptions.ts";
import { formatUsd } from "./money.ts";
import type { AccountStore } from "./store.ts";
import { MIN_BALANCE_TO_START_MICROS } from "./top-ups.ts";
import { OLDEST_SUPPORTED_CLI } from "./versions.ts";

/** What a route answers. The website turns it into a Response; tests read it as is. */
export interface RouteResult<T> {
  status: number;
  body: T | ApiError;
}

export interface AccountServices {
  store: AccountStore;
  keys: ApiKeys;
  logins: DeviceLogins;
}

const NOT_SIGNED_IN: RouteResult<never> = {
  status: 401,
  body: { error: "This rendr command isn't signed in, or its sign-in was revoked. Run `rendr login`.", code: "sign-in" },
};

function badRequest(error: string): RouteResult<never> {
  return { status: 400, body: { error } };
}

function field(body: unknown, name: string): string | undefined {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return typeof value === "string" ? value : undefined;
}

/**
 * POST /api/device. `siteUrl` is the website's own address, for the approval link; `requestedFrom` the internet
 * address asking, when known.
 */
export async function startDeviceLogin(
  services: AccountServices,
  body: unknown,
  siteUrl: string,
  requestedFrom?: string,
): Promise<RouteResult<DeviceStartResponse>> {
  const client = field(body, "client");
  const keyHash = field(body, "keyHash");
  if (client === undefined || keyHash === undefined) {
    return badRequest('Send {"client": "<what is signing in>", "keyHash": "<SHA-256 of the key the command made, in hex>"}.');
  }
  let start;
  try {
    start = await services.logins.start(client, keyHash, requestedFrom);
  } catch (error) {
    if (error instanceof CloudError && error.code === "busy") return { status: 429, body: { error: error.message } };
    if (error instanceof CloudError && error.code === "invalid") return badRequest(error.message);
    throw error;
  }
  const url = new URL("/device", siteUrl);
  url.searchParams.set("code", start.userCode);
  return {
    status: 200,
    body: {
      deviceCode: start.deviceCode,
      userCode: start.userCode,
      verificationUrl: url.toString(),
      expiresAt: new Date(start.expiresAt).toISOString(),
      intervalSeconds: start.intervalSeconds,
    },
  };
}

/** POST /api/device/token */
export async function pollDeviceLogin(services: AccountServices, body: unknown): Promise<RouteResult<DeviceTokenResponse>> {
  const deviceCode = field(body, "deviceCode");
  if (!deviceCode) return badRequest('Send {"deviceCode": "<the code /api/device gave>"}.');
  const result = await services.logins.poll(deviceCode);
  if (result.status !== "approved") return { status: 200, body: { status: result.status } };
  return { status: 200, body: { status: "approved", email: result.account.email } };
}

/** GET /api/me. `siteUrl` is the website's own address, for the top-up link. */
export async function describeMe(services: AccountServices, authorization: string | null, siteUrl: string, selling = false): Promise<RouteResult<MeResponse>> {
  const key = await services.keys.authenticate(authorization);
  if (!key) return NOT_SIGNED_IN;
  const account = await services.store.account(key.userId);
  if (!account) return NOT_SIGNED_IN;
  return {
    status: 200,
    body: {
      email: account.email,
      balanceMicros: account.balanceMicros,
      ...(selling && { plansAvailable: true }),
      ...(account.subscription && { subscription: publicPlan(account.subscription) }),
      skills: hasSkills(account),
      balance: account.subscription ? `${account.subscription.credits.toFixed(2)} credits` : formatUsd(account.balanceMicros),
      audioRates: audioRates(account),
      canStart: canStart(account),
      minimumToStart: account.subscription ? "1 credit" : formatUsd(MIN_BALANCE_TO_START_MICROS),
      topUpUrl: new URL(account.subscription || selling ? "/dashboard?tab=billing" : "/dashboard", siteUrl).toString(),
    },
  };
}

/** POST /api/logout */
export async function revokeOwnKey(services: AccountServices, authorization: string | null): Promise<RouteResult<{ revoked: true }>> {
  const key = await services.keys.authenticate(authorization);
  if (!key) return NOT_SIGNED_IN;
  await services.keys.revoke(key.id, key.userId);
  return { status: 200, body: { revoked: true } };
}

/** GET /api/version. `latest` is what the downloads say was published last. */
export function describeVersions(latest: string | null): RouteResult<VersionResponse> {
  return { status: 200, body: { latest, oldestSupported: OLDEST_SUPPORTED_CLI } };
}
