import {
  CloudError,
  MIN_BALANCE_TO_START_MICROS,
  partPlan,
  scopeKey,
  STORAGE_PROXY_ADDRESS,
  unscopeKey,
  type AccountStore,
  type Clock,
  type DownloadResponse,
  type ListResponse,
  type MachineStore,
  type ReadResponse,
  type SignedRequest,
  type UnfinishedResponse,
} from "@rendr/core";

import type { StorageBackend } from "./cloud.ts";
import { nothingLeft, tooLowToStart } from "./messages.ts";

const GB = 1024 ** 3;

export interface StorageLimits {
  storageQuotaBytes: number;
  downloadBytesPerDay: number;
  siteUrl: string;
}

/**
 * Each customer's files, in their own folder of rendr's bucket (scopeKey). Anyone signed in can read and list their
 * own files, and delete them. Storing more needs a balance above $0 and room under the customer's quota; getting ready
 * to start a machine (prepare) needs what starting one does, $10. Bodies go straight between the customer and S3 by
 * presigned requests, each signed for its exact size, so what the server counts is what S3 takes.
 */
export class CustomerStorage {
  #backend: StorageBackend;
  #store: AccountStore & MachineStore;
  #clock: Clock;
  #limits: StorageLimits;
  /** Customers who stored something since the last recount. */
  #touched = new Set<string>();

  constructor(deps: { backend: StorageBackend; store: AccountStore & MachineStore; clock: Clock; limits: StorageLimits }) {
    this.#backend = deps.backend;
    this.#store = deps.store;
    this.#clock = deps.clock;
    this.#limits = deps.limits;
  }

  /** The address machines reach their files at: their storage proxy. Only for a customer who could start a machine. */
  async prepare(uid: string): Promise<{ address: string }> {
    const balance = (await this.#store.account(uid))?.balanceMicros ?? 0;
    if (balance < MIN_BALANCE_TO_START_MICROS) throw tooLowToStart(balance, this.#limits.siteUrl);
    return { address: STORAGE_PROXY_ADDRESS };
  }

  async read(uid: string, key: string): Promise<ReadResponse> {
    const found = await this.#backend.readVersioned(scopeKey(uid, key));
    if (!found) return { found: false };
    return { found: true, text: found.text, version: found.version, ...(found.modified ? { modified: found.modified.toISOString() } : {}) };
  }

  async write(uid: string, key: string, text: string): Promise<void> {
    const bytes = Buffer.byteLength(text);
    await this.#writable(uid, bytes);
    await this.#backend.write(scopeKey(uid, key), text);
    await this.#stored(uid, bytes);
  }

  async writeIf(uid: string, key: string, text: string, version: string | undefined): Promise<{ written: boolean }> {
    const bytes = Buffer.byteLength(text);
    await this.#writable(uid, bytes);
    const written = await this.#backend.writeIf(scopeKey(uid, key), text, version);
    if (written) await this.#stored(uid, bytes);
    return { written };
  }

  async list(uid: string, prefix: string): Promise<ListResponse> {
    const files = await this.#backend.list(scopeKey(uid, prefix));
    return {
      files: files.flatMap((file) => {
        const key = unscopeKey(uid, file.key);
        return key ? [{ key, size: file.size, ...(file.modified ? { modified: file.modified.toISOString() } : {}) }] : [];
      }),
    };
  }

  /** Allowed whatever the balance: removing files frees room. */
  async remove(uid: string, keys: string[]): Promise<void> {
    const scoped = keys.map((key) => scopeKey(uid, key));
    const sizes = await Promise.all(scoped.map((key) => this.#backend.size(key)));
    await this.#backend.remove(scoped);
    await this.#store.addStoredBytes(uid, -sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0));
  }

  async uploadWhole(uid: string, key: string, size: number): Promise<SignedRequest> {
    checkSize(size);
    await this.#writable(uid, size);
    const request = await this.#backend.presignPut(scopeKey(uid, key), size);
    await this.#stored(uid, size);
    return request;
  }

  async unfinished(uid: string, key: string): Promise<UnfinishedResponse> {
    return { uploads: await this.#backend.unfinished(scopeKey(uid, key)) };
  }

  async uploadStart(uid: string, key: string, size: number): Promise<{ uploadId: string }> {
    checkSize(size);
    await this.#writable(uid, size);
    return { uploadId: await this.#backend.startUpload(scopeKey(uid, key)) };
  }

  /** A part's request, for the part `number` of a file of `size` bytes split as uploads split it (partPlan). */
  async uploadPart(uid: string, key: string, size: number, uploadId: string, number: number, partSize: number, sha256: string): Promise<SignedRequest> {
    checkSize(size);
    const { count, sizeOf } = partPlan(size);
    if (!Number.isInteger(number) || number < 1 || number > count || partSize !== sizeOf(number)) {
      throw new CloudError("invalid", `Part ${number} of a ${size}-byte file isn't ${partSize} bytes.`);
    }
    if (!/^[A-Za-z0-9+/]{43}=$/.test(sha256)) throw new CloudError("invalid", "A part's SHA-256 is 32 bytes in base64.");
    await this.#writable(uid, 0);
    return this.#backend.presignPart(scopeKey(uid, key), uploadId, number, partSize, sha256);
  }

  async uploadComplete(uid: string, key: string, size: number, uploadId: string, parts: { number: number; etag: string; sha256: string }[]): Promise<void> {
    checkSize(size);
    await this.#backend.completeUpload(scopeKey(uid, key), uploadId, parts);
    await this.#stored(uid, size);
  }

  /** A presigned GET, counted against the customer's daily download allowance from `offset` on. */
  async download(uid: string, key: string, offset: number): Promise<DownloadResponse> {
    const scoped = scopeKey(uid, key);
    const size = await this.#backend.size(scoped);
    if (size === undefined) return { found: false };
    const day = new Date(this.#clock.now()).toISOString().slice(0, 10);
    const bytes = Math.max(0, size - Math.max(0, Math.floor(offset) || 0));
    if (!(await this.#store.countDownload(uid, bytes, this.#limits.downloadBytesPerDay, day))) {
      throw new CloudError(
        "storage-quota",
        `That's more than rendr downloads for you in a day (${Math.round(this.#limits.downloadBytesPerDay / GB)} GB). It carries on tomorrow (UTC); a video instead of frames is much smaller.`,
      );
    }
    return { found: true, request: await this.#backend.presignGet(scoped) };
  }

  /** Counts again what each customer who stored something lately keeps, since lifecycle rules delete old job files. */
  async recountTouched(): Promise<void> {
    const touched = [...this.#touched];
    this.#touched.clear();
    for (const uid of touched) await this.#recount(uid);
  }

  /** Throws unless the customer may store `bytes` more. A count over the quota is checked again before refusing. */
  async #writable(uid: string, bytes: number): Promise<void> {
    const balance = (await this.#store.account(uid))?.balanceMicros ?? 0;
    if (balance <= 0) throw nothingLeft(balance, this.#limits.siteUrl);
    if ((await this.#store.storedBytes(uid)) + bytes <= this.#limits.storageQuotaBytes) return;
    if ((await this.#recount(uid)) + bytes <= this.#limits.storageQuotaBytes) return;
    throw new CloudError(
      "storage-quota",
      `rendr keeps up to ${Math.round(this.#limits.storageQuotaBytes / GB)} GB of files for you, and that's used up. Remove files you no longer need (\`rendr project files\`), then try again.`,
    );
  }

  async #stored(uid: string, bytes: number): Promise<void> {
    this.#touched.add(uid);
    await this.#store.addStoredBytes(uid, bytes);
  }

  async #recount(uid: string): Promise<number> {
    const [jobs, projects] = await Promise.all([this.#backend.list(scopeKey(uid, "jobs/")), this.#backend.list(scopeKey(uid, "projects/"))]);
    const total = [...jobs, ...projects].reduce((sum, file) => sum + file.size, 0);
    await this.#store.setStoredBytes(uid, total);
    return total;
  }
}

/** S3 takes up to 5 TB in one object; rendr's parts go to 10,000 of them. */
function checkSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > 5 * 1024 * GB) throw new CloudError("invalid", "That isn't a file size rendr can upload.");
}
