/**
 * The HTTP calls between the rendr command and rendr's server (the website, apps/site), as JSON. The server's
 * routes are thin wrappers over routes.ts, and the command calls them through client.ts, so both sides use
 * these shapes. A failed call answers `ApiError` with a message for the user. Every call sends and answers the
 * version headers in versions.ts.
 */

export const API_PATHS = {
  /** POST DeviceStartRequest → DeviceStartResponse */
  device: "/api/device",
  /** POST DeviceTokenRequest → DeviceTokenResponse */
  deviceToken: "/api/device/token",
  /** GET, signed in → MeResponse */
  me: "/api/me",
  /** POST, signed in: revokes the key it's sent with → { revoked: true } */
  logout: "/api/logout",
  /** GET → VersionResponse */
  version: "/api/version",
  /** GET: the installer script, text (`curl -fsSL <site>/install | sh`) */
  install: "/install",
} as const;

export interface DeviceStartRequest {
  /** What's signing in, shown on the approval page, like "rendr on studio-mac". */
  client: string;
  /**
   * SHA-256, in lowercase hex, of the key the command made for itself (`rendr_` and 43 base64url characters). It
   * works once the sign-in is approved; the key itself never leaves the command.
   */
  keyHash: string;
}

export interface DeviceStartResponse {
  deviceCode: string;
  userCode: string;
  /** The approval page, with the code filled in. */
  verificationUrl: string;
  /** ISO time. */
  expiresAt: string;
  intervalSeconds: number;
}

export interface DeviceTokenRequest {
  deviceCode: string;
}

/** "approved": the command's key works now, for this account. Every poll until it expires says so again. */
export type DeviceTokenResponse = { status: "pending" | "slow_down" | "denied" | "expired" } | { status: "approved"; email: string };

export interface MeResponse {
  subscription?: ReturnType<typeof import("./subscriptions.ts").publicPlan>;
  /** What new audio clips cost this account, in the units it pays in. */
  audioRates?: import("./subscriptions.ts").AudioRates;
  email: string;
  plansAvailable?: boolean;
  /**
   * Whether this account may use rendr's skills (skills.ts): bought once, or with a plan. Absent from a website from
   * before the skills were sold.
   */
  skills?: boolean;
  /** In millionths of a US dollar. */
  balanceMicros: number;
  /** Like "$10.00". */
  balance: string;
  /** Whether rendr would start a GPU machine for this account now: the server decides, from the balance. */
  canStart: boolean;
  /** The least balance rendr starts a GPU machine with, like "$10.00". */
  minimumToStart: string;
  /** Where the person adds money: the website's dashboard. */
  topUpUrl: string;
}

export interface VersionResponse {
  /** The newest rendr command published, or null before the first release. */
  latest: string | null;
  /** Older commands are refused. */
  oldestSupported: string;
}

export interface ApiError {
  error: string;
  /**
   * "sign-in": the key sent is unknown or revoked, so the command forgets it. Only rendr's own routes say so: a
   * 401 without it came from something in front of them (a proxy, a deployment's protection).
   */
  code?: "sign-in";
}
