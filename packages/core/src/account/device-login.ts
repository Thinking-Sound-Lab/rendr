import { randomInt } from "node:crypto";
import { isIP } from "node:net";

import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import { newSecret, sha256, type ApiKeys } from "./api-keys.ts";
import type { Account, AccountStore, DeviceLogin, DeviceLoginStatus } from "./store.ts";

/** How long a sign-in can wait to be approved, and then how long the command has to collect its key. */
export const DEVICE_LOGIN_MS = 10 * 60_000;
/** How often the waiting command asks whether its sign-in is approved. */
export const POLL_SECONDS = 5;
/** At most this many sign-ins start from one network (see `networkOf`) in DEVICE_LOGIN_MS, so nobody can flood the table. */
export const SIGN_INS_PER_ADDRESS = 10;
/** A key's SHA-256, in hex, as the command sends it. */
const KEY_HASH = /^[0-9a-f]{64}$/;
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

/**
 * The network an internet address belongs to, as sign-ins count and compare them: an IPv4 address as is, and an
 * IPv6 address's first 64 bits, like "2001:db8:1:2::/64". One home or office gets a whole /64, and its computers
 * (even one computer, from one minute to the next) use many addresses in it. Undefined when it isn't an address.
 */
export function networkOf(address: string | undefined): string | undefined {
  const text = address?.trim().replace(/^\[(.*)\]$/, "$1").replace(/%.*$/, "");
  if (!text) return undefined;
  const version = isIP(text);
  if (version === 4) return text;
  if (version !== 6) return undefined;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(text);
  if (mapped) return mapped[1];
  const [left = "", right] = text.split("::");
  const groups = (part: string) => (part ? part.split(":") : []);
  // An IPv4 address written at the end stands for two groups.
  const count = (parts: string[]) => parts.reduce((total, part) => total + (part.includes(".") ? 2 : 1), 0);
  const all = right === undefined ? groups(left) : [...groups(left), ...Array<string>(8 - count(groups(left)) - count(groups(right))).fill("0"), ...groups(right)];
  return `${all
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}

/** The client is whatever the command said it is: keep it short and printable before showing it. */
function cleanClient(client: string): string {
  const clean = client.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || "rendr";
}

export interface DeviceLoginStart {
  /** The secret the command polls with. It only asks: the key is the command's own, made before it started. */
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
  /** The network it was started from (see `networkOf`), and when, so the person can tell it's theirs. */
  requestedFrom?: string;
  startedAt: number;
}

/** "needs-code": approving from another network than the sign-in came from takes typing the command's code. */
export type ApproveResult = "approved" | "denied" | "expired" | "not-found" | "already-decided" | "needs-code";

export type PollResult = { status: "pending" | "slow_down" | "denied" | "expired" } | { status: "approved"; account: Account };

/**
 * Signing in the rendr command, as `gh auth login` does: the command starts a sign-in and shows a code, its
 * person approves that code on the website (where they're signed in already), and the command, polling, learns
 * that its key works. The command makes the key itself and sends only its SHA-256, so no answer carries a secret:
 * one lost on the way (a poll stopped at the command's deadline, a dropped connection) is simply asked for again.
 * The person never copies a key, and the approval page names what asked.
 *
 * Someone else could start a sign-in and send its link to a person, hoping they approve it for their account
 * (RFC 8628 §5.4). One click approves only from the network the sign-in came from (the agent opened the person's
 * own browser); from anywhere else the person types the code their own command shows, and the page tells them
 * never to type one someone gave them. That makes the attack harder, not impossible: whoever sent the link knows its
 * code and can ask for it to be typed, and someone sharing the person's network (an office, a café, a mobile
 * carrier's shared address) gets one click. Either way, it takes the person approving a sign-in they didn't start.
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

  /**
   * `keyHash`: the SHA-256, in hex, of the key the command made for itself. `requestedFrom`: the internet address
   * asking, when the server knows it.
   */
  async start(client: string, keyHash: string, requestedFrom?: string): Promise<DeviceLoginStart> {
    if (!KEY_HASH.test(keyHash)) throw new CloudError("invalid", "keyHash must be the SHA-256, in lowercase hex, of the key the command made.");
    const now = this.#clock.now();
    await this.#store.removeDeviceLogins(now);
    for (let attempt = 1; ; attempt++) {
      const deviceCode = newSecret();
      const login: DeviceLogin = {
        codeHash: sha256(deviceCode),
        userCode: newUserCode(),
        client: cleanClient(client),
        requestedFrom: networkOf(requestedFrom),
        keyHash,
        status: "pending",
        createdAt: now,
        expiresAt: now + DEVICE_LOGIN_MS,
      };
      const added = await this.#store.addDeviceLogin(login, { since: now - DEVICE_LOGIN_MS, count: SIGN_INS_PER_ADDRESS });
      if (added === "added") return { deviceCode, userCode: login.userCode, expiresAt: login.expiresAt, intervalSeconds: POLL_SECONDS };
      if (added === "busy") {
        throw new CloudError("busy", "Too many sign-ins were started from this network in the last few minutes. Wait 10 minutes, then run `rendr login` again.");
      }
      // Another sign-in has this code: draw another. Five in a row means something else is wrong.
      if (attempt === 5) throw new Error("Five new sign-in codes in a row were taken already");
    }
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

  /** Whether one click may approve this sign-in from `approverAddress`: only from the network it was started from. */
  static oneClick(view: Pick<DeviceLoginView, "requestedFrom">, approverAddress: string | undefined): boolean {
    return view.requestedFrom !== undefined && view.requestedFrom === networkOf(approverAddress);
  }

  /**
   * The signed-in person approves the sign-in for their account, which is made if it's their first. From another
   * network than the sign-in's, `typedCode` must be the code, as the person typed it from their command.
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

  /**
   * The command asks about its sign-in. Once it's approved, every ask until it expires gets the same answer, and
   * the command's key is on the person's account from the first.
   */
  async poll(deviceCode: string): Promise<PollResult> {
    const login = await this.#store.deviceLoginByHash(sha256(deviceCode));
    if (!login || this.#expired(login)) return { status: "expired" };
    if (login.status === "denied") return { status: "denied" };
    const now = this.#clock.now();

    if (login.status === "pending") {
      // A second early is network jitter, not a client ignoring the interval.
      if (login.lastPolledAt !== undefined && now - login.lastPolledAt < (POLL_SECONDS - 1) * 1000) return { status: "slow_down" };
      await this.#store.updateDeviceLogin(login.codeHash, "pending", { lastPolledAt: now });
      return { status: "pending" };
    }

    // Approved, or approved and asked about already. Adding the key again is a no-op, so a failure on the way, or
    // two polls at once, leave one key, and the next poll finishes what this one didn't.
    if (!login.userId) return { status: "expired" };
    const account = await this.#store.account(login.userId);
    if (!account) throw new Error(`No account for user ${login.userId}, who approved a sign-in`);
    const key = await this.#keys.adopt(login.userId, login.keyHash, login.client);
    // Revoked since (signed out, or on the website), or, were two sign-ins started with one key, someone else's.
    if (key.revokedAt !== undefined || key.userId !== login.userId) return { status: "expired" };
    if (login.status === "approved") await this.#store.updateDeviceLogin(login.codeHash, "approved", { status: "used" });
    return { status: "approved", account };
  }

  async #byCode(userCode: string): Promise<DeviceLogin | undefined> {
    const code = normalizeUserCode(userCode);
    return code === undefined ? undefined : this.#store.deviceLoginByCode(code);
  }

  #expired(login: DeviceLogin): boolean {
    return this.#clock.now() >= login.expiresAt;
  }
}
