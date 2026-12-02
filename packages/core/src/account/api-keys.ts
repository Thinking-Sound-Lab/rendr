import { createHash, randomBytes } from "node:crypto";

import { systemClock, type Clock } from "../cloud/clock.ts";
import type { ApiKey, AccountStore } from "./store.ts";

/** Every key starts with this, so it's recognizable if it's ever pasted somewhere it shouldn't be. */
export const API_KEY_PREFIX = "rendr_";
/** A key's last use is written at most this often, so each request isn't also a write. */
const TOUCH_MS = 60 * 60_000;
const BEARER = /^Bearer\s+(rendr_[A-Za-z0-9_-]{43})\s*$/;

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** 256 random bits, URL-safe: device codes and keys. */
export function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * The keys the rendr command signs in with. Only their hashes are kept: the command makes its own key and sends
 * only the hash (`adopt`), and a key made here (`create`) is shown once.
 */
export class ApiKeys {
  #store: AccountStore;
  #clock: Clock;

  constructor(deps: { store: AccountStore; clock?: Clock }) {
    this.#store = deps.store;
    this.#clock = deps.clock ?? systemClock;
  }

  async create(userId: string, name: string): Promise<{ token: string; key: ApiKey }> {
    const token = API_KEY_PREFIX + newSecret();
    const key = await this.#store.addApiKey({ userId, keyHash: sha256(token), name, createdAt: this.#clock.now() });
    return { token, key };
  }

  /** The key a command made for itself, by its SHA-256: added to the user's keys, or the one added already. */
  adopt(userId: string, keyHash: string, name: string): Promise<ApiKey> {
    return this.#store.addApiKey({ userId, keyHash, name, createdAt: this.#clock.now() });
  }

  /** The key in an `Authorization: Bearer rendr_...` header, or undefined when there's none or it's revoked. */
  async authenticate(authorization: string | null | undefined): Promise<ApiKey | undefined> {
    const token = authorization?.match(BEARER)?.[1];
    if (!token) return undefined;
    const key = await this.#store.apiKeyByHash(sha256(token));
    if (!key || key.revokedAt !== undefined) return undefined;
    const now = this.#clock.now();
    if (key.lastUsedAt === undefined || now - key.lastUsedAt >= TOUCH_MS) await this.#store.touchApiKey(key.id, now);
    return key;
  }

  list(userId: string): Promise<ApiKey[]> {
    return this.#store.apiKeys(userId);
  }

  /** False when the key isn't the user's or is already revoked. */
  revoke(id: string, userId: string): Promise<boolean> {
    return this.#store.revokeApiKey(id, userId, this.#clock.now());
  }
}
