import { randomUUID } from "node:crypto";

import {
  ApiKeys,
  DeviceLogins,
  describeMe,
  pollDeviceLogin,
  revokeOwnKey,
  startDeviceLogin,
  API_PATHS,
  checkClientVersion,
  describeVersions,
  LATEST_HEADER,
  VERSION_HEADER,
  type Account,
  type AccountServices,
  type AccountStore,
  type ApiKey,
  type Clock,
  type DeviceLogin,
  type DeviceLoginStatus,
} from "@rendr/core";

/** The store Supabase is in production, in memory, with the same one-step conditional updates. */
export class MemoryAccountStore implements AccountStore {
  logins = new Map<string, DeviceLogin>();
  keys = new Map<string, ApiKey>();
  accounts = new Map<string, Account>();

  /** Counts and adds with no await in between, so it's one step, as Supabase's add_device_login is. */
  async addDeviceLogin(login: DeviceLogin, limit: { since: number; count: number }): Promise<"added" | "busy" | "code-taken"> {
    const all = [...this.logins.values()];
    if (login.requestedFrom !== undefined && all.filter((one) => one.requestedFrom === login.requestedFrom && one.createdAt >= limit.since).length >= limit.count) {
      return "busy";
    }
    if (all.some((one) => one.userCode === login.userCode || one.codeHash === login.codeHash)) return "code-taken";
    this.logins.set(login.codeHash, { ...login });
    return "added";
  }

  async deviceLoginByCode(userCode: string): Promise<DeviceLogin | undefined> {
    const login = [...this.logins.values()].find((one) => one.userCode === userCode);
    return login && { ...login };
  }

  async deviceLoginByHash(codeHash: string): Promise<DeviceLogin | undefined> {
    const login = this.logins.get(codeHash);
    return login && { ...login };
  }

  async updateDeviceLogin(codeHash: string, from: DeviceLoginStatus, change: Partial<DeviceLogin>): Promise<boolean> {
    const login = this.logins.get(codeHash);
    if (!login || login.status !== from) return false;
    Object.assign(login, change);
    return true;
  }

  async removeDeviceLogins(expiredBefore: number): Promise<void> {
    for (const [hash, login] of this.logins) if (login.expiresAt < expiredBefore) this.logins.delete(hash);
  }

  async addApiKey(key: Omit<ApiKey, "id">): Promise<ApiKey> {
    const existing = [...this.keys.values()].find((one) => one.keyHash === key.keyHash);
    if (existing) return { ...existing };
    const saved = { ...key, id: randomUUID() };
    this.keys.set(saved.id, saved);
    return { ...saved };
  }

  async apiKeyByHash(keyHash: string): Promise<ApiKey | undefined> {
    const key = [...this.keys.values()].find((one) => one.keyHash === keyHash);
    return key && { ...key };
  }

  async apiKeys(userId: string): Promise<ApiKey[]> {
    return [...this.keys.values()]
      .filter((key) => key.userId === userId && key.revokedAt === undefined)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((key) => ({ ...key }));
  }

  async revokeApiKey(id: string, userId: string, at: number): Promise<boolean> {
    const key = this.keys.get(id);
    if (!key || key.userId !== userId || key.revokedAt !== undefined) return false;
    key.revokedAt = at;
    return true;
  }

  async touchApiKey(id: string, at: number): Promise<void> {
    const key = this.keys.get(id);
    if (key) key.lastUsedAt = at;
  }

  async saveAccount(userId: string, email: string): Promise<void> {
    const account = this.accounts.get(userId);
    if (account) account.email = email;
    else this.accounts.set(userId, { userId, email, balanceMicros: 0 });
  }

  async account(userId: string): Promise<Account | undefined> {
    const account = this.accounts.get(userId);
    return account && { ...account };
  }
}

export function accountServices(clock: Clock, store = new MemoryAccountStore()): AccountServices & { store: MemoryAccountStore } {
  const keys = new ApiKeys({ store, clock });
  return { store, keys, logins: new DeviceLogins({ store, keys, clock }) };
}

export const SITE = "https://rendr.test";

/**
 * rendr's server as `fetch` sees it: the website's routes (apps/site/app/api) are these same functions behind
 * Next.js, and apps/site/lib/api.ts's version checks, so this is the contract the command relies on, without HTTP.
 */
export function serverFetch(
  services: AccountServices,
  onRequest: (path: string) => void = () => {},
  versions: { latest?: string; oldest?: string } = {},
  /** The internet address the server sees requests come from. */
  address?: string,
): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    onRequest(url.pathname);
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = new Headers(init?.headers);
    const authorization = headers.get("authorization");
    const answer = (route: { status: number; body: unknown }) =>
      Response.json(route.body, { status: route.status, headers: versions.latest ? { [LATEST_HEADER]: versions.latest } : {} });
    if (url.pathname === API_PATHS.version) return answer(describeVersions(versions.latest ?? null));
    const refusal = checkClientVersion(headers.get(VERSION_HEADER), versions.oldest);
    if (refusal) return answer(refusal);
    const route =
      url.pathname === API_PATHS.device && init?.method === "POST"
        ? await startDeviceLogin(services, body, url.origin, address)
        : url.pathname === API_PATHS.deviceToken && init?.method === "POST"
          ? await pollDeviceLogin(services, body)
          : url.pathname === API_PATHS.me && init?.method === "GET"
            ? await describeMe(services, authorization)
            : url.pathname === API_PATHS.logout && init?.method === "POST"
              ? await revokeOwnKey(services, authorization)
              : { status: 404, body: { error: "no such route" } };
    return answer(route);
  };
}
