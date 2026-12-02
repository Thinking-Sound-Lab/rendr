/**
 * What rendr's server keeps about the people who use it: their accounts, the sign-ins the rendr command
 * starts, and the keys it gets from them. Supabase keeps them in production (apps/site/lib/accounts.ts);
 * tests use a store in memory.
 */

export type DeviceLoginStatus = "pending" | "approved" | "denied" | "used";

/** A sign-in started by `rendr login`, waiting for its person to approve it on the website. */
export interface DeviceLogin {
  /** SHA-256 of the device code. Only the waiting command has the code itself. */
  codeHash: string;
  /** What the person sees in the command and on the website, like "BCDF-GHJK". */
  userCode: string;
  /** What asked to sign in, like "rendr on studio-mac". The command says so, and nothing checks it. */
  client: string;
  /**
   * The network the sign-in was started from, when the server knows it: the IPv4 address, or an IPv6 address's
   * /64, like "2001:db8:1:2::/64", which is one home or office (see `networkOf`).
   */
  requestedFrom?: string;
  /**
   * SHA-256 of the key the command made for itself. Once the sign-in is approved, the command's poll adds the key
   * to the person's account; the key itself never leaves the command.
   */
  keyHash: string;
  status: DeviceLoginStatus;
  /** Who approved it. */
  userId?: string;
  createdAt: number;
  /** After this it can't be approved, or, once approved, collected. */
  expiresAt: number;
  lastPolledAt?: number;
}

/** A key the rendr command sends with each request. Only its SHA-256 is kept. */
export interface ApiKey {
  id: string;
  userId: string;
  keyHash: string;
  /** What it was made for: the client of the sign-in that made it. */
  name: string;
  createdAt: number;
  lastUsedAt?: number;
  revokedAt?: number;
}

export interface Account {
  userId: string;
  email: string;
  /** In millionths of a US dollar (see money.ts). */
  balanceMicros: number;
}

export interface AccountStore {
  /**
   * Adds a sign-in, unless `limit.count` sign-ins were started from its `requestedFrom` since `limit.since`.
   * Counting and adding are one step in the store, so requests at once can't all count fewer than the limit.
   * "code-taken" when its user code or code hash is taken already.
   */
  addDeviceLogin(login: DeviceLogin, limit: { since: number; count: number }): Promise<"added" | "busy" | "code-taken">;
  deviceLoginByCode(userCode: string): Promise<DeviceLogin | undefined>;
  deviceLoginByHash(codeHash: string): Promise<DeviceLogin | undefined>;
  /**
   * Changes the sign-in only if its status is still `from`, as one step in the store, so two requests can't
   * both approve it or both collect its key. True when it changed.
   */
  updateDeviceLogin(
    codeHash: string,
    from: DeviceLoginStatus,
    change: Partial<Pick<DeviceLogin, "status" | "userId" | "expiresAt" | "lastPolledAt">>,
  ): Promise<boolean>;
  /** Deletes the sign-ins that expired before `time`. */
  removeDeviceLogins(expiredBefore: number): Promise<void>;
  /** Adds a key, or, when there's one with its hash already, returns that one unchanged. */
  addApiKey(key: Omit<ApiKey, "id">): Promise<ApiKey>;
  apiKeyByHash(keyHash: string): Promise<ApiKey | undefined>;
  /** The user's keys that aren't revoked, newest first. */
  apiKeys(userId: string): Promise<ApiKey[]>;
  /** Revokes one of the user's keys. False when it isn't theirs or is already revoked. */
  revokeApiKey(id: string, userId: string, at: number): Promise<boolean>;
  touchApiKey(id: string, at: number): Promise<void>;

  /** Creates the user's account with nothing in it, or updates its email. Never changes the balance. */
  saveAccount(userId: string, email: string): Promise<void>;
  account(userId: string): Promise<Account | undefined>;
}
