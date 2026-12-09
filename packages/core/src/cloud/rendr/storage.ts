import { createWriteStream, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";

import { CloudError } from "../errors.ts";
import type { JobStorage, StoredFile } from "../machine.ts";
import { uploadInParts, type UploadTransport } from "../upload.ts";
import type { GpuApi } from "./api.ts";
import { GPU_PATHS, type DownloadResponse, type ListResponse, type ReadResponse, type SignedRequest, type UnfinishedResponse } from "./protocol.ts";

/**
 * The customer's files in rendr's storage, through rendr's GPU server. Small files (records, scripts) go through the
 * server as JSON; file bodies go straight to S3 with requests the server presigned, so uploads resume and downloads
 * carry on just as they did against S3 (../upload.ts, and download below).
 */
export class RendrStorage implements JobStorage {
  #api: GpuApi;
  #fetch: typeof fetch;

  constructor(api: GpuApi, fetchFn: typeof fetch = fetch) {
    this.#api = api;
    this.#fetch = fetchFn;
  }

  /** The address machines reach their files at. The server checks the balance is enough to start a machine first. */
  async prepare(_routeId: string): Promise<string> {
    return (await this.#api.call<{ address: string }>(GPU_PATHS.prepare, {})).address;
  }

  async upload(key: string, file: string, options: { signal?: AbortSignal; resume?: boolean } = {}): Promise<void> {
    await uploadInParts(file, (size) => this.#transport(key, size), options);
  }

  #transport(key: string, size: number): UploadTransport {
    const api = this.#api;
    const put = (request: SignedRequest, body: Buffer, signal: AbortSignal | undefined) => this.#put(key, request, body, signal);
    return {
      async putWhole(body, signal) {
        await put(await api.call<SignedRequest>(GPU_PATHS.uploadWhole, { key, size }, { signal }), body, signal);
      },
      async unfinished(signal) {
        const { uploads } = await api.call<UnfinishedResponse>(GPU_PATHS.uploadUnfinished, { key }, { signal });
        // The server signs an upload's parts only for the size it started for: one of a file that's another size now starts again.
        return uploads.filter((upload) => upload.size === size).map((upload) => ({ uploadId: upload.uploadId, parts: async () => upload.parts }));
      },
      async start(signal) {
        return (await api.call<{ uploadId: string }>(GPU_PATHS.uploadStart, { key, size }, { signal })).uploadId;
      },
      async putPart(uploadId, number, body, sha256, signal) {
        const request = await api.call<SignedRequest>(GPU_PATHS.uploadPart, { key, size, uploadId, number, partSize: body.length, sha256 }, { signal });
        return (await put(request, body, signal)).headers.get("etag") ?? "";
      },
      async complete(uploadId, parts) {
        await api.call(GPU_PATHS.uploadComplete, { key, size, uploadId, parts });
      },
    };
  }

  /** Sends a presigned PUT. Content-Length is set by fetch from the body, which is what it was signed for. */
  async #put(key: string, request: SignedRequest, body: Buffer, signal: AbortSignal | undefined): Promise<Response> {
    let response: Response;
    try {
      response = await this.#fetch(request.url, { method: "PUT", headers: sendable(request.headers), body: body as Uint8Array<ArrayBuffer>, signal });
    } catch (error) {
      signal?.throwIfAborted();
      throw new CloudError("unreachable", `Couldn't upload ${key}: ${(error as Error).message}. Check the internet connection and try again.`);
    }
    if (!response.ok) throw new CloudError("server", `Storage turned down an upload of ${key} (${response.status}). Try again.`);
    await response.arrayBuffer();
    return response;
  }

  async write(key: string, text: string): Promise<void> {
    await this.#api.call(GPU_PATHS.write, { key, text });
  }

  async read(key: string): Promise<string | undefined> {
    return (await this.readVersioned(key))?.text;
  }

  async readVersioned(key: string): Promise<{ text: string; version: string; modified?: Date } | undefined> {
    const answer = await this.#api.call<ReadResponse>(GPU_PATHS.read, { key });
    if (!answer.found) return undefined;
    return { text: answer.text ?? "", version: answer.version ?? "", ...(answer.modified ? { modified: new Date(answer.modified) } : {}) };
  }

  async writeIf(key: string, text: string, version: string | undefined): Promise<boolean> {
    return (await this.#api.call<{ written: boolean }>(GPU_PATHS.writeIf, { key, text, version })).written;
  }

  async list(prefix: string): Promise<StoredFile[]> {
    const { files } = await this.#api.call<ListResponse>(GPU_PATHS.list, { prefix });
    return files.map((file) => ({ key: file.key, size: file.size, ...(file.modified ? { modified: new Date(file.modified) } : {}) }));
  }

  async remove(keys: string[]): Promise<void> {
    for (let at = 0; at < keys.length; at += 1000) await this.#api.call(GPU_PATHS.remove, { keys: keys.slice(at, at + 1000) });
  }

  /**
   * Written beside the target, then renamed, so a half-downloaded frame never looks finished. The ETag beside it says
   * which version of the file it holds the start of, so a stopped download carries on only on the same one.
   */
  async download(key: string, file: string, options: { signal?: AbortSignal } = {}): Promise<void> {
    const partial = `${file}.part`;
    const version = `${file}.part.etag`;
    const from = existsSync(partial) && existsSync(version) ? statSync(partial).size : 0;
    const answer = await this.#api.call<DownloadResponse>(GPU_PATHS.download, { key, offset: from }, { signal: options.signal });
    if (!answer.found || !answer.request) throw new CloudError("not-found", `${key} isn't in rendr's storage.`);
    const resume: Record<string, string> = from > 0 ? { range: `bytes=${from}-`, "if-match": readFileSync(version, "utf8") } : {};
    let response: Response;
    try {
      response = await this.#fetch(answer.request.url, { headers: { ...sendable(answer.request.headers), ...resume }, signal: options.signal });
    } catch (error) {
      options.signal?.throwIfAborted();
      throw new CloudError("unreachable", `Couldn't download ${key}: ${(error as Error).message}. Check the internet connection and try again.`);
    }
    // 412: the file changed since the part was downloaded. 416: the part is already all of it, or more.
    if (from > 0 && (response.status === 412 || response.status === 416)) {
      await response.arrayBuffer();
      rmSync(partial, { force: true });
      rmSync(version, { force: true });
      return this.download(key, file, options);
    }
    if (!response.ok || !response.body) throw new CloudError("download-failed", `Couldn't download ${key}: storage answered ${response.status}. Try again.`);
    if (from === 0) writeFileSync(version, response.headers.get("etag") ?? "");
    await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), createWriteStream(partial, { flags: from > 0 ? "a" : "w" }), {
      signal: options.signal,
    });
    renameSync(partial, file);
    rmSync(version, { force: true });
  }
}

/** The signed headers fetch may send itself: it sets Host and Content-Length from the address and body. */
function sendable(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !/^(host|content-length)$/i.test(name)));
}
