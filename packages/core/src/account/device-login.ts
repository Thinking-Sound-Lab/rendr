import { randomInt } from "node:crypto";

import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import { newSecret, sha256, type ApiKeys } from "./api-keys.ts";
import type { Account, AccountStore, DeviceLogin, DeviceLoginStatus } from "./store.ts";

/** How long a sign-in can wait to be approved, and then how long the command has to collect its key. */
export const DEVICE_LOGIN_MS = 10 * 60_000;
/** How often the waiting command asks whether its sign-in is approved. */
export const POLL_SECONDS = 5;
/** At most this many sign-ins start from one internet address in DEVICE_LOGIN_MS, so nobody can flood the table. */
export const SIGN_INS_PER_ADDRESS = 10;
/** Consonants only, so a code never spells a word, and none that are easy to misread. */
const ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
const CODE_LETTERS = 8;

/** "bcdf ghjk", "BCDFGHJK" and "BCDF-GHJK" are the same code. Undefined when it can't be one. */
export function normalizeUserCode(text: string): string | undefined {
  const letters = text.toUpperCase().replace(/[\s-]/g, "");
  if (letters.length !== CODE_LETTERS || [...letters].some((letter) => !ALPHABET.includes(letter))) return undefined;
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

function newUserCode(): string {
  let letters = "";
  for (let i = 0; i < CODE_LETTERS; i++) letters += ALPHABET[randomInt(ALPHABET.length)];
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** The client is whatever the command said it is: keep it short and printable before showing it. */
function cleanClient(client: string): string {
  const clean = client.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || "rendr";
}

export interface DeviceLoginStart {
  /** The secret the command polls with. */
  deviceCode: string;
  userCode: string;
  expiresAt: number;
  intervalSeconds: number;
}

/** What the approval page shows. */
export interface DeviceLoginView {
  userCode: string;
  client: string;
  status: DeviceLoginStatus | "expired";
  /** Where and when it was started, so the person can tell it's theirs. */
  requestedFrom?: string;
  startedAt: number;
}

/** "needs-code": approving from another address than the sign-in came from takes typing the command's code. */
export type ApproveResult = "approved" | "denied" | "expired" | "not-found" | "already-decided" | "needs-code";

export type PollResult =
  | { status: "pending" | "slow_down" | "denied" | "expired" }
  | { status: "approved"; token: string; account: Account };

/**
 * Signing in the rendr command, as `gh auth login` does: the command starts a sign-in and shows a code, its
 * person approves that code on the website (where they're signed in already), and the command, polling,
 * gets a key of its own. The person never copies a key, and the approval page names what asked.
 *
 * Someone else could start a sign-in and send its link to a person, hoping they approve it for their account
 * (RFC 8628 §5.4). So one click approves only from the internet address the sign-in came from (the agent opened
 * the person's own browser); from anywhere else the person types the code their own command shows.
 */
export class DeviceLogins {
  #store: AccountStore;
  #keys: ApiKeys;
  #clock: Clock;

  constructor(deps: { store: AccountStore; keys: ApiKeys; clock?: Clock }) {
    this.#store = deps.store;
    this.#keys = deps.keys;
    this.#clock = deps.clock ?? systemClock;
  }

  /** `requestedFrom`: the internet address asking, when the server knows it. */
  async start(client: string, requestedFrom?: string): Promise<DeviceLoginStart> {
    const now = this.#clock.now();
    if (requestedFrom !== undefined && (await this.#store.countDeviceLogins(requestedFrom, now - DEVICE_LOGIN_MS)) >= SIGN_INS_PER_ADDRESS) {
      throw new CloudError("busy", "Too many sign-ins were started from this network in the last few minutes. Wait 10 minutes, then run `rendr login` again.");
    }
    await this.#store.removeDeviceLogins(now);
    const deviceCode = newSecret();
    const login: DeviceLogin = {
      codeHash: sha256(deviceCode),
      userCode: newUserCode(),
      client: cleanClient(client),
      requestedFrom,
      status: "pending",
      createdAt: now,
      expiresAt: now + DEVICE_LOGIN_MS,
    };
    await this.#store.addDeviceLogin(login);
    return { deviceCode, userCode: login.userCode, expiresAt: login.expiresAt, intervalSeconds: POLL_SECONDS };
  }

  async describe(userCode: string): Promise<DeviceLoginView | undefined> {
    const login = await this.#byCode(userCode);
    if (!login) return undefined;
    return {
      userCode: login.userCode,
      client: login.client,
      status: this.#expired(login) ? "expired" : login.status,
      requestedFrom: login.requestedFrom,
      startedAt: login.createdAt,
    };
  }

  /** Whether one click may approve this sign-in from `approverAddress`, without typing its code. */
  static oneClick(view: Pick<DeviceLoginView, "requestedFrom">, approverAddress: string | undefined): boolean {
    return view.requestedFrom !== undefined && view.requestedFrom === approverAddress;
  }

  /**
   * The signed-in person approves the sign-in for their account, which is made if it's their first. From another
   * address than the sign-in's, `typedCode` must be the code, as the person typed it from their command.
   */
  async approve(
    userCode: string,
    user: { id: string; email: string },
    check: { approverAddress?: string; typedCode?: string } = {},
  ): Promise<ApproveResult> {
    const login = await this.#byCode(userCode);
    if (!login) return "not-found";
    if (this.#expired(login)) return "expired";
    if (login.status !== "pending") return "already-decided";
    const typed = check.typedCode === undefined ? undefined : normalizeUserCode(check.typedCode);
    if (!DeviceLogins.oneClick(login, check.approverAddress) && typed !== login.userCode) return "needs-code";
    await this.#store.saveAccount(user.id, user.email);
    // The command may not be waiting (an agent runs it again once the person says so): give it time to come back.
    const approved = await this.#store.updateDeviceLogin(login.codeHash, "pending", {
      status: "approved",
      userId: user.id,
      expiresAt: this.#clock.now() + DEVICE_LOGIN_MS,
    });
    return approved ? "approved" : "already-decided";
  }

  async deny(userCode: string): Promise<ApproveResult> {
    const login = await this.#byCode(userCode);
    if (!login) return "not-found";
    if (this.#expired(login)) return "expired";
    if (login.status !== "pending") return "already-decided";
    return (await this.#store.updateDeviceLogin(login.codeHash, "pending", { status: "denied" })) ? "denied" : "already-decided";
  }

  /** The command asks about its sign-in. Once approved, the first ask gets the key; any later one, "expired". */
  async poll(deviceCode: string): Promise<PollResult> {
    const login = await this.#store.deviceLoginByHash(sha256(deviceCode));
    if (!login || login.status === "used" || this.#expired(login)) return { status: "expired" };
    if (login.status === "denied") return { status: "denied" };
    const now = this.#clock.now();

    if (login.status === "pending") {
      // A second early is network jitter, not a client ignoring the interval.
      if (login.lastPolledAt !== undefined && now - login.lastPolledAt < (POLL_SECONDS - 1) * 1000) return { status: "slow_down" };
      await this.#store.updateDeviceLogin(login.codeHash, "pending", { lastPolledAt: now });
      return { status: "pending" };
    }

    // Approved. The key is made before the sign-in is marked used, so a failure on the way leaves it approved
    // for the next poll. Of two polls at once, only one marks it used; the other's key is revoked.
    if (!login.userId) return { status: "expired" };
    const account = await this.#store.account(login.userId);
    if (!account) throw new Error(`No account for user ${login.userId}, who approved a sign-in`);
    const { token, key } = await this.#keys.create(login.userId, login.client);
    if (!(await this.#store.updateDeviceLogin(login.codeHash, "approved", { status: "used" }))) {
      await this.#keys.revoke(key.id, login.userId);
      return { status: "expired" };
    }
    return { status: "approved", token, account };
  }

  async #byCode(userCode: string): Promise<DeviceLogin | undefined> {
    const code = normalizeUserCode(userCode);
    return code === undefined ? undefined : this.#store.deviceLoginByCode(code);
  }

  #expired(login: DeviceLogin): boolean {
    return this.#clock.now() >= login.expiresAt;
  }
}
