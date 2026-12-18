import { LATEST_HEADER, VERSION_HEADER } from "../../account/versions.ts";
import { CLIENT_HEADER, clientHeader } from "../../analytics/agent.ts";
import { systemClock, type Clock } from "../clock.ts";
import { CloudError, type CloudErrorCode } from "../errors.ts";

/*
 * rendr's GPU server (packages/server) over HTTP, with this computer's rendr key (RendrAccount.withKey). Errors come
 * back as `{ error, code }` and become the CloudError the server raised, so the services above (projects, render jobs)
 * react to "no-capacity" or "quota" exactly as they did when they talked to AWS themselves.
 */

/** Long enough for the server to start a machine (a few AWS requests), short of agents' shell timeouts. */
const REQUEST_MS = 60_000;
/** Waits before each retry of a request the server refused as too many at once ("busy"): about 6 s in all. */
const BUSY_WAITS_MS = [250, 500, 1000, 1500, 2500];

const CODES = new Set<CloudErrorCode>([
  "not-set-up",
  "already-set-up",
  "setup-incomplete",
  "busy",
  "sign-in",
  "permission",
  "quota",
  "no-capacity",
  "no-default-network",
  "not-offered",
  "timeout",
  "scene-not-ready",
  "no-such-job",
  "no-such-project",
  "download-failed",
  "unreachable",
  "outdated",
  "server",
  "update-failed",
  "invalid",
  "balance",
  "storage-quota",
  "not-found",
]);

export interface GpuApiOptions {
  /** The server's address, from RendrConfig.gpuUrl. */
  gpuUrl: string;
  /** Who's calling: RendrAccount, or anything else that hands out a rendr key the same way. */
  account: { withKey<T>(call: (token: string) => Promise<T>): Promise<T> };
  fetch?: typeof fetch;
  /** What waits between retries are measured on; tests pass a fake one. */
  clock?: Clock;
  clientVersion?: string;
  onLatestVersion?: (version: string) => void;
}

export class GpuApi {
  readonly gpuUrl: string;
  #account: GpuApiOptions["account"];
  #fetch: typeof fetch;
  #clock: Clock;
  #clientVersion: string | undefined;
  #onLatestVersion: ((version: string) => void) | undefined;

  constructor(options: GpuApiOptions) {
    this.gpuUrl = options.gpuUrl.replace(/\/$/, "");
    this.#account = options.account;
    this.#fetch = options.fetch ?? fetch;
    this.#clock = options.clock ?? systemClock;
    this.#clientVersion = options.clientVersion;
    this.#onLatestVersion = options.onLatestVersion;
  }

  /**
   * POSTs `body` to `path` and returns the answer. A request the server turned away as too many at once ("busy",
   * refused before it did anything) is sent again after a short wait, a few times. With `retry`, a request that didn't
   * reach the server (or whose answer didn't come back) is sent again too, twice at most: only for calls that are safe
   * to repeat, like a launch with its launch id.
   */
  async call<T>(path: string, body: unknown, options: { signal?: AbortSignal; retry?: boolean } = {}): Promise<T> {
    return this.#account.withKey(async (token) => {
      let busy = 0;
      let unreachable = 0;
      for (;;) {
        try {
          return await this.#send<T>(token, path, body, options.signal);
        } catch (error) {
          if (!(error instanceof CloudError) || options.signal?.aborted) throw error;
          let wait: number | undefined;
          if (error.code === "busy" && busy < BUSY_WAITS_MS.length) wait = BUSY_WAITS_MS[busy++];
          else if (error.code === "unreachable" && options.retry && unreachable < 2) wait = 500 * 2 ** unreachable++;
          if (wait === undefined) throw error;
          await this.#clock.sleep(wait);
        }
      }
    });
  }

  async #send<T>(token: string, path: string, body: unknown, signal: AbortSignal | undefined): Promise<T> {
    const timeout = AbortSignal.timeout(REQUEST_MS);
    let response: Response;
    try {
      response = await this.#fetch(`${this.gpuUrl}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          // Which surface and agent are calling, for the server's usage counts (analytics/agent.ts).
          [CLIENT_HEADER]: clientHeader(),
          ...(this.#clientVersion ? { [VERSION_HEADER]: this.#clientVersion, "user-agent": `rendr/${this.#clientVersion}` } : {}),
        },
        body: JSON.stringify(body ?? {}),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      signal?.throwIfAborted();
      throw new CloudError("unreachable", `rendr's GPU server (${this.gpuUrl}) can't be reached: ${(error as Error).message}. Check the internet connection and try again.`);
    }
    const latest = response.headers.get(LATEST_HEADER);
    if (latest) this.#onLatestVersion?.(latest);
    const text = await response.text();
    let answer: unknown;
    try {
      answer = text ? JSON.parse(text) : {};
    } catch {
      answer = undefined;
    }
    if (response.ok && answer !== undefined) return answer as T;
    const { error, code } = (answer ?? {}) as { error?: unknown; code?: unknown };
    if (typeof error === "string" && typeof code === "string" && CODES.has(code as CloudErrorCode)) throw new CloudError(code as CloudErrorCode, error);
    if (response.status === 401) throw new CloudError("server", "Something in front of rendr's GPU server turned the request down. Try again in a minute.");
    throw new CloudError("server", typeof error === "string" ? error : `rendr's GPU server answered ${response.status}. Try again in a minute.`);
  }
}
