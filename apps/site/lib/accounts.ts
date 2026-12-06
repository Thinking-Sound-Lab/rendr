import { ApiKeys, DeviceLogins, type Account, type AccountServices, type AccountStore, type ApiKey, type DeviceLogin, type DeviceLoginStatus } from "@rendr/core/account";

import { createAdminClient } from "./supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

interface DeviceLoginRow {
  code_hash: string;
  user_code: string;
  client: string;
  requested_from: string | null;
  key_hash: string;
  status: DeviceLoginStatus;
  user_id: string | null;
  created_at: string;
  expires_at: string;
  last_polled_at: string | null;
}

interface ApiKeyRow {
  id: string;
  user_id: string;
  key_hash: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

interface AccountRow {
  user_id: string;
  email: string;
  balance_micros: number;
}

const iso = (time: number) => new Date(time).toISOString();
const time = (text: string) => Date.parse(text);
const maybeTime = (text: string | null) => (text === null ? undefined : Date.parse(text));

function check<T>(result: { data: T; error: { message: string } | null }, doing: string): T {
  if (result.error) throw new Error(`Couldn't ${doing} in Supabase: ${result.error.message}`);
  return result.data;
}

/** The rows a query returned: none rather than null. */
function rows<T>(result: { data: T[] | null; error: { message: string } | null }, doing: string): T[] {
  return check(result, doing) ?? [];
}

function deviceLogin(row: DeviceLoginRow): DeviceLogin {
  return {
    codeHash: row.code_hash,
    userCode: row.user_code,
    client: row.client,
    requestedFrom: row.requested_from ?? undefined,
    keyHash: row.key_hash,
    status: row.status,
    userId: row.user_id ?? undefined,
    createdAt: time(row.created_at),
    expiresAt: time(row.expires_at),
    lastPolledAt: maybeTime(row.last_polled_at),
  };
}

function apiKey(row: ApiKeyRow): ApiKey {
  return {
    id: row.id,
    userId: row.user_id,
    keyHash: row.key_hash,
    name: row.name,
    createdAt: time(row.created_at),
    lastUsedAt: maybeTime(row.last_used_at),
    revokedAt: maybeTime(row.revoked_at),
  };
}

/** rendr's accounts in Supabase's Postgres: the tables in supabase/migrations, reached with the secret key. */
export class SupabaseAccountStore implements AccountStore {
  #db: Db;

  constructor(db: Db = createAdminClient()) {
    this.#db = db;
  }

  async addDeviceLogin(login: DeviceLogin, limit: { since: number; count: number }): Promise<"added" | "busy" | "code-taken"> {
    // Counted and added in one step, in Postgres (supabase/migrations/*_device_login_keys.sql).
    const outcome = check(
      await this.#db.rpc("add_device_login", {
        p_code_hash: login.codeHash,
        p_user_code: login.userCode,
        p_client: login.client,
        p_requested_from: login.requestedFrom ?? null,
        p_key_hash: login.keyHash,
        p_created_at: iso(login.createdAt),
        p_expires_at: iso(login.expiresAt),
        p_since: iso(limit.since),
        p_limit: limit.count,
      }),
      "save a sign-in",
    );
    if (outcome === "added" || outcome === "busy" || outcome === "code-taken") return outcome;
    throw new Error(`Supabase's add_device_login answered ${JSON.stringify(outcome)}`);
  }

  async deviceLoginByCode(userCode: string): Promise<DeviceLogin | undefined> {
    const row = check(await this.#db.from("device_logins").select().eq("user_code", userCode).maybeSingle<DeviceLoginRow>(), "read a sign-in");
    return row ? deviceLogin(row) : undefined;
  }

  async deviceLoginByHash(codeHash: string): Promise<DeviceLogin | undefined> {
    const row = check(await this.#db.from("device_logins").select().eq("code_hash", codeHash).maybeSingle<DeviceLoginRow>(), "read a sign-in");
    return row ? deviceLogin(row) : undefined;
  }

  async updateDeviceLogin(
    codeHash: string,
    from: DeviceLoginStatus,
    change: Partial<Pick<DeviceLogin, "status" | "userId" | "expiresAt" | "lastPolledAt">>,
  ): Promise<boolean> {
    const row: Partial<DeviceLoginRow> = {};
    if (change.status !== undefined) row.status = change.status;
    if (change.userId !== undefined) row.user_id = change.userId;
    if (change.expiresAt !== undefined) row.expires_at = iso(change.expiresAt);
    if (change.lastPolledAt !== undefined) row.last_polled_at = iso(change.lastPolledAt);
    // One UPDATE ... WHERE status = from: of two requests at once, only one changes it.
    const changed = rows(
      await this.#db.from("device_logins").update(row).eq("code_hash", codeHash).eq("status", from).select("code_hash"),
      "update a sign-in",
    );
    return changed.length > 0;
  }

  async removeDeviceLogins(expiredBefore: number): Promise<void> {
    check(await this.#db.from("device_logins").delete().lt("expires_at", iso(expiredBefore)), "clear old sign-ins");
  }

  async addApiKey(key: Omit<ApiKey, "id">): Promise<ApiKey> {
    // A key with this hash already (a second poll for one sign-in) is left as it is.
    check(
      await this.#db
        .from("api_keys")
        .upsert({ user_id: key.userId, key_hash: key.keyHash, name: key.name, created_at: iso(key.createdAt) }, { onConflict: "key_hash", ignoreDuplicates: true }),
      "save a key",
    );
    const saved = await this.apiKeyByHash(key.keyHash);
    if (!saved) throw new Error("Supabase saved a key but can't find it");
    return saved;
  }

  async apiKeyByHash(keyHash: string): Promise<ApiKey | undefined> {
    const row = check(await this.#db.from("api_keys").select().eq("key_hash", keyHash).maybeSingle<ApiKeyRow>(), "read a key");
    return row ? apiKey(row) : undefined;
  }

  async apiKeys(userId: string): Promise<ApiKey[]> {
    return rows(
      await this.#db.from("api_keys").select().eq("user_id", userId).is("revoked_at", null).order("created_at", { ascending: false }).returns<ApiKeyRow[]>(),
      "list keys",
    ).map(apiKey);
  }

  async revokeApiKey(id: string, userId: string, at: number): Promise<boolean> {
    const revoked = rows(
      await this.#db.from("api_keys").update({ revoked_at: iso(at) }).eq("id", id).eq("user_id", userId).is("revoked_at", null).select("id"),
      "revoke a key",
    );
    return revoked.length > 0;
  }

  async touchApiKey(id: string, at: number): Promise<void> {
    check(await this.#db.from("api_keys").update({ last_used_at: iso(at) }).eq("id", id), "record a key's use");
  }

  async saveAccount(userId: string, email: string): Promise<void> {
    // Only the email is sent, so on conflict only the email changes: never the balance.
    check(await this.#db.from("accounts").upsert({ user_id: userId, email }, { onConflict: "user_id" }), "save an account");
  }

  async account(userId: string): Promise<Account | undefined> {
    const row = check(
      await this.#db.from("accounts").select("user_id, email, balance_micros").eq("user_id", userId).maybeSingle<AccountRow>(),
      "read an account",
    );
    return row ? { userId: row.user_id, email: row.email, balanceMicros: Number(row.balance_micros) } : undefined;
  }
}

/** The account services, on Supabase. Made per request: nothing is shared between requests. */
export function accountServices(): AccountServices {
  const store = new SupabaseAccountStore();
  const keys = new ApiKeys({ store });
  return { store, keys, logins: new DeviceLogins({ store, keys }) };
}
