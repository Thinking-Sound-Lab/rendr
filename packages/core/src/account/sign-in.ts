import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";

import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import type { MeResponse } from "./api.ts";
import { RendrApi } from "./client.ts";
import { isSafeWebAddress } from "../web-address.ts";
import { API_KEY_PREFIX, newSecret, sha256 } from "./api-keys.ts";
import { DEVICE_LOGIN_MS } from "./device-login.ts";

/** This computer's key for rendr, readable only by its owner. */
export const CREDENTIALS_FILE = join(homedir(), ".rendr", "credentials.json");
/** A sign-in waiting to be approved, so the next `rendr login` carries on with the same code. */
export const LOGIN_FILE = join(homedir(), ".rendr", "login.json");

interface Credentials {
  apiUrl: string;
  token: string;
  email: string;
}

interface PendingLogin {
  apiUrl: string;
  /** The key this command made for the sign-in, which works once it's approved. Only its hash was sent. */
  token: string;
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  expiresAt: string;
  intervalSeconds: number;
}

export type LoginResult =
  | { status: "signed-in"; email: string; apiUrl: string; already: boolean }
  | { status: "waiting"; userCode: string; verificationUrl: string; expiresAt: string; browserOpened: boolean };

export interface RendrAccountDeps {
  /** rendr's website, which is also its API. */
  apiUrl: string;
  /** A key given some other way (RENDR_API_KEY), used instead of this computer's sign-in. */
  apiKey?: string;
  fetch?: typeof fetch;
  clock?: Clock;
  files?: { credentials: string; login: string };
  /** Opens a page in this computer's browser. False when it couldn't. */
  openBrowser?: (url: string) => boolean;
  /** What the approval page says is signing in. */
  client?: string;
  /** This command's version, sent with each request. */
  clientVersion?: string;
  /** Called with the newest published version whenever the server says it. */
  onLatestVersion?: (version: string) => void;
}

/**
 * The rendr command's sign-in. `login` starts one (opening the approval page in the browser when it can)
 * and waits for the person to approve it; the key it gets is kept in ~/.rendr/credentials.json, and every
 * request to rendr's server sends it.
 */
export class RendrAccount {
  readonly apiUrl: string;
  #apiKey: string | undefined;
  #fetch: typeof fetch | undefined;
  #clock: Clock;
  #files: { credentials: string; login: string };
  #openBrowser: (url: string) => boolean;
  #client: string;
  #clientVersion: string | undefined;
  #onLatestVersion: ((version: string) => void) | undefined;

  constructor(deps: RendrAccountDeps) {
    this.apiUrl = deps.apiUrl;
    this.#apiKey = deps.apiKey || undefined;
    this.#fetch = deps.fetch;
    this.#clock = deps.clock ?? systemClock;
    this.#files = deps.files ?? { credentials: CREDENTIALS_FILE, login: LOGIN_FILE };
    this.#openBrowser = deps.openBrowser ?? openInBrowser;
    this.#client = deps.client ?? `rendr on ${hostname().replace(/\.local$/, "")}`;
    this.#clientVersion = deps.clientVersion;
    this.#onLatestVersion = deps.onLatestVersion;
  }

  /**
   * Signs in, or carries on with the sign-in an earlier call started. When it starts one and can't open the
   * browser, it returns the link at once, for an agent to show; otherwise it waits for the approval until
   * `waitMs` from now. No request outlasts that: a poll still going then is stopped, and it says to run again. The
   * key is this command's own, so a poll stopped after the server approved loses nothing: the next one hears it.
   */
  async login(options: {
    waitMs: number;
    openBrowser?: boolean;
    onProgress?: (message: string) => void;
  }): Promise<LoginResult> {
    const onProgress = options.onProgress ?? (() => {});
    if (this.#apiKey) throw new CloudError("invalid", "RENDR_API_KEY is set, so rendr uses that key and doesn't sign in. Unset it to sign in.");

    const saved = this.#credentials();
    if (saved) {
      try {
        const me = await this.#api(saved.token).me();
        return { status: "signed-in", email: me.email, apiUrl: this.apiUrl, already: true };
      } catch (error) {
        if (!(error instanceof CloudError && error.code === "sign-in")) throw error;
        rmSync(this.#files.credentials, { force: true });
        onProgress("This computer's sign-in was revoked. Signing in again.");
      }
    }

    const deadline = this.#clock.now() + options.waitMs;
    let pending = this.#pending();
    let started = false;
    let opened = false;
    for (;;) {
      if (!pending) {
        const token = API_KEY_PREFIX + newSecret();
        const start = await this.#api().startLogin(this.#client, sha256(token));
        pending = { apiUrl: this.apiUrl, token, ...start };
        writePrivate(this.#files.login, pending);
        started = true;
        opened = options.openBrowser !== false && isSafeWebAddress(start.verificationUrl) && this.#openBrowser(start.verificationUrl);
        onProgress(
          opened
            ? `Opened the sign-in page in the browser. Approve it there if it shows the code ${start.userCode}.`
            : `To sign in, open ${start.verificationUrl} and approve it if it shows the code ${start.userCode}.`,
        );
        if (!opened) return waiting(pending, opened);
      }

      const left = deadline - this.#clock.now();
      if (left <= 0) return waiting(pending, opened);
      const stop = this.#clock.timeout(left);
      let result;
      try {
        result = await this.#api().pollLogin(pending.deviceCode, stop);
      } catch (error) {
        if (stop.aborted) return waiting(pending, opened);
        throw error;
      }
      if (result.status === "approved") {
        writePrivate(this.#files.credentials, { apiUrl: this.apiUrl, token: pending.token, email: result.email } satisfies Credentials);
        rmSync(this.#files.login, { force: true });
        return { status: "signed-in", email: result.email, apiUrl: this.apiUrl, already: false };
      }
      if (result.status === "denied") {
        rmSync(this.#files.login, { force: true });
        throw new CloudError("sign-in", `The sign-in with the code ${pending.userCode} was denied on the website. Run \`rendr login\` to start again.`);
      }
      if (result.status === "expired") {
        rmSync(this.#files.login, { force: true });
        if (started) throw new CloudError("sign-in", `The code ${pending.userCode} expired before it was approved. Run \`rendr login\` for a new one.`);
        // An earlier call's code ran out: start a new one, once.
        pending = undefined;
        continue;
      }

      const interval = (pending.intervalSeconds + (result.status === "slow_down" ? 5 : 0)) * 1000;
      if (this.#clock.now() + interval > deadline) return waiting(pending, opened);
      await this.#clock.sleep(interval);
    }
  }

  /** Who this computer is signed in as, and their balance. */
  async whoami(): Promise<MeResponse> {
    return this.#signedIn((api) => api.me());
  }

  /** Revokes this computer's key on the server and forgets it here. */
  async logout(): Promise<{ email?: string; revoked: boolean; reachedServer: boolean }> {
    rmSync(this.#files.login, { force: true });
    const saved = this.#credentials();
    if (!saved) return { revoked: false, reachedServer: false };
    let reachedServer = true;
    try {
      await this.#api(saved.token).logout();
    } catch (error) {
      // A key the server doesn't know is as good as revoked.
      if (!(error instanceof CloudError && error.code === "sign-in")) reachedServer = false;
    }
    rmSync(this.#files.credentials, { force: true });
    return { email: saved.email, revoked: reachedServer, reachedServer };
  }

  /**
   * Runs `call` with this computer's key, for a request to rendr that needs it (the account API, or the GPU server,
   * cloud/rendr/api.ts). A key rendr says it doesn't know (a CloudError "sign-in") is forgotten, unless it came from
   * RENDR_API_KEY.
   */
  async withKey<T>(call: (token: string) => Promise<T>): Promise<T> {
    const token = this.#apiKey ?? this.#credentials()?.token;
    if (!token) throw new CloudError("sign-in", `This computer isn't signed in to rendr (${this.apiUrl}). Run \`rendr login\`.`);
    try {
      return await call(token);
    } catch (error) {
      if (error instanceof CloudError && error.code === "sign-in" && !this.#apiKey) rmSync(this.#files.credentials, { force: true });
      throw error;
    }
  }

  /** rendr's server with this computer's key, for a call that needs it. */
  async #signedIn<T>(call: (api: RendrApi) => Promise<T>): Promise<T> {
    return this.withKey((token) => call(this.#api(token)));
  }

  #api(token?: string): RendrApi {
    return new RendrApi({ apiUrl: this.apiUrl, token, fetch: this.#fetch, clientVersion: this.#clientVersion, onLatestVersion: this.#onLatestVersion });
  }

  #credentials(): Credentials | undefined {
    const saved = readJson<Credentials>(this.#files.credentials);
    return saved?.apiUrl === this.apiUrl && typeof saved.token === "string" ? (saved as Credentials) : undefined;
  }

  /** The sign-in an earlier call started with this server, unless it can't be collected any more. */
  #pending(): PendingLogin | undefined {
    const pending = readJson<PendingLogin>(this.#files.login);
    if (pending?.apiUrl !== this.apiUrl || typeof pending.deviceCode !== "string" || typeof pending.token !== "string") return undefined;
    // Approving it gives the command more time, so only the server knows for sure until then.
    return Date.parse(pending.expiresAt ?? "") + DEVICE_LOGIN_MS > this.#clock.now() ? (pending as PendingLogin) : undefined;
  }
}

function waiting(pending: PendingLogin, browserOpened: boolean): LoginResult {
  return { status: "waiting", userCode: pending.userCode, verificationUrl: pending.verificationUrl, expiresAt: pending.expiresAt, browserOpened };
}

/** The system's own opener. On Linux only with a display, where xdg-open could otherwise start a text browser. */
function openInBrowser(url: string): boolean {
  const command =
    process.platform === "darwin" ? "open" : process.platform === "linux" && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) ? "xdg-open" : undefined;
  if (!command) return false;
  return spawnSync(command, [url], { stdio: "ignore", timeout: 10_000 }).status === 0;
}

function readJson<T>(file: string): Partial<T> | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    return typeof value === "object" && value !== null ? (value as Partial<T>) : undefined;
  } catch {
    return undefined;
  }
}

/** Written whole (never half a file) and readable only by this user: these files hold secrets. */
function writePrivate(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  chmodSync(temporary, 0o600);
  renameSync(temporary, file);
}
