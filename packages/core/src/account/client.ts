import { CloudError, errorText } from "../cloud/errors.ts";
import { API_PATHS, type ApiError, type DeviceStartResponse, type DeviceTokenResponse, type MeResponse, type VersionResponse } from "./api.ts";
import { LATEST_HEADER, VERSION_HEADER } from "./versions.ts";

/** A request that hangs this long has failed. */
const REQUEST_MS = 30_000;

export interface RendrApiOptions {
  apiUrl: string;
  token?: string;
  fetch?: typeof fetch;
  /** This command's version, sent with each request. */
  clientVersion?: string;
  /** Called with the newest published version whenever the server says it. */
  onLatestVersion?: (version: string) => void;
}

/** rendr's server, as the rendr command calls it. */
export class RendrApi {
  readonly apiUrl: string;
  #token: string | undefined;
  #fetch: typeof fetch;
  #clientVersion: string | undefined;
  #onLatestVersion: (version: string) => void;

  constructor(options: RendrApiOptions) {
    this.apiUrl = options.apiUrl;
    this.#token = options.token;
    this.#fetch = options.fetch ?? fetch;
    this.#clientVersion = options.clientVersion;
    this.#onLatestVersion = options.onLatestVersion ?? (() => {});
  }

  /** `keyHash`: SHA-256 of the key this command made, which works once the sign-in is approved. */
  startLogin(client: string, keyHash: string): Promise<DeviceStartResponse> {
    return this.#json("POST", API_PATHS.device, { client, keyHash });
  }

  /** `signal` stops the request early, e.g. at the command's deadline; the call then rejects with its reason. */
  pollLogin(deviceCode: string, signal?: AbortSignal): Promise<DeviceTokenResponse> {
    return this.#json("POST", API_PATHS.deviceToken, { deviceCode }, signal);
  }

  me(): Promise<MeResponse> {
    return this.#json("GET", API_PATHS.me);
  }

  async logout(): Promise<void> {
    await this.#json("POST", API_PATHS.logout);
  }

  versions(): Promise<VersionResponse> {
    return this.#json("GET", API_PATHS.version);
  }

  /** The website's installer, which installs its newest rendr. */
  async installScript(): Promise<string> {
    const response = await this.#send("GET", API_PATHS.install);
    const text = await response.text();
    if (!response.ok || !text.startsWith("#!/bin/sh")) {
      throw new CloudError("update-failed", `rendr's website didn't give its installer (${response.status} ${response.statusText}). Try again in a minute.`);
    }
    return text;
  }

  async #json<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await this.#send(method, path, body, signal);
    const text = await response.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    if (response.ok && json !== undefined) return json as T;
    const refusal = typeof json === "object" && json !== null ? (json as Partial<ApiError>) : undefined;
    const message = typeof refusal?.error === "string" ? refusal.error : undefined;
    if (response.status === 401) {
      // Only rendr's own routes say the key is no good; a 401 from anything in front of them leaves it be.
      if (refusal?.code === "sign-in") throw new CloudError("sign-in", message ?? "This rendr command isn't signed in, or its sign-in was revoked. Run `rendr login`.");
      throw new CloudError(
        "server",
        `Something in front of rendr's server at ${this.apiUrl} refused ${method} ${path} (401 ${response.statusText}), so this computer's sign-in is kept. Check that RENDR_API_URL is rendr's website, and try again in a minute.`,
      );
    }
    if (response.status === 426) throw new CloudError("outdated", message ?? "This rendr is too old for rendr's server. Run `rendr update`.");
    if (response.status === 429) throw new CloudError("busy", message ?? "rendr's server is getting too many requests from here. Wait a few minutes and try again.");
    throw new CloudError("server", message ?? `rendr's server answered ${response.status} ${response.statusText} to ${method} ${path}. Try again in a minute.`);
  }

  async #send(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.#token) headers.authorization = `Bearer ${this.#token}`;
    if (this.#clientVersion) {
      headers[VERSION_HEADER] = this.#clientVersion;
      headers["user-agent"] = `rendr/${this.#clientVersion}`;
    }

    let response: Response;
    try {
      response = await this.#fetch(new URL(path, this.apiUrl), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([AbortSignal.timeout(REQUEST_MS), signal]) : AbortSignal.timeout(REQUEST_MS),
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      throw new CloudError("unreachable", `Couldn't reach rendr at ${this.apiUrl} (${errorText(error)}). Check the internet connection and try again.`);
    }
    const latest = response.headers.get(LATEST_HEADER);
    if (latest) this.#onLatestVersion(latest);
    return response;
  }
}
