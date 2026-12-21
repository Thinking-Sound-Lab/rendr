import { canStart, hasCredits, hasSkills } from "@rendr/core/account";
import { randomUUID } from "node:crypto";

import {
  CloudError,
  PART_BYTES,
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

import { UPLOAD_PRESIGN_SECONDS, type StorageBackend } from "./cloud.ts";
import { needsSkills, nothingLeft, tooLowToStart } from "./messages.ts";

const GB = 1024 ** 3;
/** S3 deletes an unfinished upload within a week (packages/infra's lifecycle); one older than this counts for nothing. */
const UPLOAD_DAYS_MS = 8 * 24 * 3_600_000;
/** The ids of whole-file uploads' records: the address handed out, counted until it's used or runs out. */
const WHOLE_UPLOAD = "put:";
/**
 * Films' production records (core's Productions), which rendr-animation's workflow keeps: writing one needs rendr's
 * skills (hasSkills). Uploads need a paying account, which has them already.
 */
const PRODUCTIONS = "projects/productions/";

export interface StorageLimits {
  storageQuotaBytes: number;
  downloadBytesPerDay: number;
  siteUrl: string;
}

/**
 * Each customer's files, in their own folder of rendr's bucket (scopeKey). Anyone signed in can read and list their
 * own files, and delete them. Getting ready to start a machine (prepare) needs what starting one does, $10; uploading
 * needs a balance above $0. Everything stored counts against the customer's quota, checked and counted in one step
 * (reserve_storage) before it's stored, so requests at once can't each squeeze under it. Bodies go straight between the
 * customer and S3 by presigned requests, each signed for its exact size: an upload in parts is counted at its whole
 * size when it starts, and its parts are signed only for that size. Downloads are signed for a short while and for the
 * range counted, so the daily allowance counts what can be fetched with them.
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
    const account = await this.#store.account(uid);
    const balance = account?.balanceMicros ?? 0;
    if (account?.subscription && !canStart(account)) throw new CloudError("balance", "A GPU needs at least 1 monthly credit. Check Billing.");
    if (!canStart(account)) throw tooLowToStart(balance, this.#limits.siteUrl);
    return { address: STORAGE_PROXY_ADDRESS };
  }

  async read(uid: string, key: string): Promise<ReadResponse> {
    const found = await this.#backend.readVersioned(scopeKey(uid, key));
    if (!found) return { found: false };
    return { found: true, text: found.text, version: found.version, ...(found.modified ? { modified: found.modified.toISOString() } : {}) };
  }

  /** Remote binary assets use the same storage quota. Generated audio may
   * have consumed the last credit, so delivery must remain possible. */
  async writeBytes(uid: string, key: string, body: Buffer): Promise<void> {
    const scoped = scopeKey(uid, key);
    await this.#skills(uid, key);
    if (!key.startsWith("jobs/mcp/")) await this.#paying(uid);
    if (!body.length || body.length > 8 * 1024 * 1024) throw new CloudError("invalid", "Invalid file size.");
    const prior = await this.#backend.head(scoped);
    await this.#reserve(uid, body.length);
    try {
      if (!(await this.#backend.writeIf(scoped, body, prior?.version))) {
        throw new CloudError("busy", "The file changed during upload. Try again.");
      }
    } catch (error) {
      await this.#store.addStoredBytes(uid, -body.length);
      throw error;
    }
    if (prior) await this.#store.addStoredBytes(uid, -prior.size);
  }

  /**
   * Records (project.json, a run's cancel marker) are written whatever the balance, within the quota, so a customer at
   * $0 can still stop and cancel what they started.
   */
  async write(uid: string, key: string, text: string): Promise<void> {
    await this.#skills(uid, key);
    const bytes = Buffer.byteLength(text);
    await this.#reserve(uid, bytes);
    try {
      await this.#backend.write(scopeKey(uid, key), text);
    } catch (error) {
      await this.#store.addStoredBytes(uid, -bytes);
      throw error;
    }
  }

  async writeIf(uid: string, key: string, text: string, version: string | undefined): Promise<{ written: boolean }> {
    await this.#skills(uid, key);
    const bytes = Buffer.byteLength(text);
    await this.#reserve(uid, bytes);
    let written = false;
    try {
      written = await this.#backend.writeIf(scopeKey(uid, key), text, version);
    } finally {
      if (!written) await this.#store.addStoredBytes(uid, -bytes);
    }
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

  /**
   * The address to upload a small file to in one request. It's counted as stored now, and recorded, so a recount keeps
   * counting it until it's used or runs out: otherwise addresses not yet used would drop out of the count and let a
   * customer collect any number of them past the quota.
   */
  async uploadWhole(uid: string, key: string, size: number): Promise<SignedRequest> {
    checkSize(size);
    // The rendr command sends a file whole only up to one part (core's upload.ts); anything bigger goes in parts.
    if (size > PART_BYTES) throw new CloudError("invalid", `A file over ${PART_BYTES / 1024 / 1024} MB is uploaded in parts.`);
    await this.#paying(uid);
    await this.#reserve(uid, size);
    const scoped = scopeKey(uid, key);
    const uploadId = `${WHOLE_UPLOAD}${randomUUID()}`;
    try {
      await this.#store.addUpload({ uploadId, userId: uid, key: scoped, size, startedAt: this.#clock.now() });
      return await this.#backend.presignPut(scoped, size);
    } catch (error) {
      await this.#store.removeUpload(uploadId).catch(() => {});
      await this.#store.addStoredBytes(uid, -size);
      throw error;
    }
  }

  /** Unfinished uploads of the key that the server started, with the size each was started for. */
  async unfinished(uid: string, key: string): Promise<UnfinishedResponse> {
    const scoped = scopeKey(uid, key);
    const uploads: UnfinishedResponse["uploads"] = [];
    for (const upload of await this.#backend.unfinished(scoped)) {
      const record = await this.#store.upload(upload.uploadId);
      if (record?.userId === uid && record.key === scoped) uploads.push({ ...upload, size: record.size });
    }
    return { uploads };
  }

  /** Counts the whole file as stored now, and records the size its parts will be signed for. */
  async uploadStart(uid: string, key: string, size: number): Promise<{ uploadId: string }> {
    checkSize(size);
    await this.#paying(uid);
    await this.#reserve(uid, size);
    const scoped = scopeKey(uid, key);
    try {
      const uploadId = await this.#backend.startUpload(scoped);
      await this.#store.addUpload({ uploadId, userId: uid, key: scoped, size, startedAt: this.#clock.now() });
      return { uploadId };
    } catch (error) {
      await this.#store.addStoredBytes(uid, -size);
      throw error;
    }
  }

  /** A part's request, for the part `number` of the upload, split as uploads split a file of the size it started for. */
  async uploadPart(uid: string, key: string, size: number, uploadId: string, number: number, partSize: number, sha256: string): Promise<SignedRequest> {
    const upload = await this.#ownUpload(uid, key, uploadId, size);
    const { count, sizeOf } = partPlan(upload.size);
    if (!Number.isInteger(number) || number < 1 || number > count || partSize !== sizeOf(number)) {
      throw new CloudError("invalid", `Part ${number} of a ${upload.size}-byte file isn't ${partSize} bytes.`);
    }
    if (!/^[A-Za-z0-9+/]{43}=$/.test(sha256)) throw new CloudError("invalid", "A part's SHA-256 is 32 bytes in base64.");
    await this.#paying(uid);
    return this.#backend.presignPart(upload.key, uploadId, number, partSize, sha256);
  }

  /** Finishes the upload, then counts what S3 actually made of it in place of the size it started for. */
  async uploadComplete(uid: string, key: string, size: number, uploadId: string, parts: { number: number; etag: string; sha256: string }[]): Promise<void> {
    const upload = await this.#ownUpload(uid, key, uploadId, size);
    await this.#backend.completeUpload(upload.key, uploadId, parts);
    await this.#store.removeUpload(uploadId);
    const stored = await this.#backend.size(upload.key);
    if (stored !== undefined && stored !== upload.size) await this.#store.addStoredBytes(uid, stored - upload.size);
  }

  /**
   * A presigned GET of the file from `offset` on, counted against the customer's daily download allowance. It's signed
   * for that range and lasts a couple of minutes, enough to start the download, so it can't fetch more than was counted
   * except by being started again at once.
   */
  async download(uid: string, key: string, offset: number): Promise<DownloadResponse> {
    const scoped = scopeKey(uid, key);
    const size = await this.#backend.size(scoped);
    if (size === undefined) return { found: false };
    // Past the end, S3 answers 416 and the client starts the download again from 0, which is counted then.
    const from = Math.max(0, Math.floor(offset) || 0);
    const day = new Date(this.#clock.now()).toISOString().slice(0, 10);
    if (!(await this.#store.countDownload(uid, Math.max(0, size - from), this.#limits.downloadBytesPerDay, day))) {
      throw new CloudError(
        "storage-quota",
        `That's more than rendr downloads for you in a day (${Math.round(this.#limits.downloadBytesPerDay / GB)} GB). It carries on tomorrow (UTC); a video instead of frames is much smaller.`,
      );
    }
    return { found: true, request: await this.#backend.presignGet(scoped, from) };
  }

  /** Counts again what each customer who stored something lately keeps, since lifecycle rules delete old job files. */
  async recountTouched(): Promise<void> {
    const touched = [...this.#touched];
    this.#touched.clear();
    for (const uid of touched) await this.#recount(uid);
  }

  /** Throws unless the customer's balance is above $0: uploading, which is what fills storage, needs one. */
  /** A production record is written only for an account with rendr's skills: bought once, or with a plan. */
  async #skills(uid: string, key: string): Promise<void> {
    if (!key.startsWith(PRODUCTIONS)) return;
    if (!hasSkills(await this.#store.account(uid), this.#clock.now())) throw needsSkills(this.#limits.siteUrl);
  }

  async #paying(uid: string): Promise<void> {
    const account = await this.#store.account(uid);
    const balance = account?.balanceMicros ?? 0;
    if (account?.subscription && !hasCredits(account)) throw new CloudError("balance", "No monthly credits remain for uploads. Check Billing.");
    if (!hasCredits(account)) throw nothingLeft(balance, this.#limits.siteUrl);
  }

  /** Counts `bytes` more as stored, or throws if that's over the quota. A count over it is made again before refusing. */
  async #reserve(uid: string, bytes: number): Promise<void> {
    const quota = this.#limits.storageQuotaBytes;
    if (!(await this.#store.reserveStorage(uid, bytes, quota))) {
      await this.#recount(uid);
      if (!(await this.#store.reserveStorage(uid, bytes, quota))) {
        throw new CloudError(
          "storage-quota",
          `rendr keeps up to ${Math.round(quota / GB)} GB of files for you, and that's used up. Remove files you no longer need (\`rendr project files\`), then try again.`,
        );
      }
    }
    this.#touched.add(uid);
  }

  /** The customer's own upload of this key, started for a file of `size` bytes. */
  async #ownUpload(uid: string, key: string, uploadId: string, size: number) {
    checkSize(size);
    const upload = uploadId.startsWith(WHOLE_UPLOAD) ? undefined : await this.#store.upload(uploadId);
    if (!upload || upload.userId !== uid || upload.key !== scopeKey(uid, key)) {
      throw new CloudError("not-found", `That upload of ${key} has ended, or isn't yours. Upload the file again.`);
    }
    if (upload.size !== size) throw new CloudError("invalid", `That upload is of a ${upload.size}-byte file, not ${size} bytes. Upload the file again.`);
    return upload;
  }

  /**
   * What the customer keeps: their files, plus the uploads under way at the size they started for. A whole-file
   * address counts until its file is there at that size or the address runs out; records of uploads that can't be
   * used any more are removed.
   */
  async #recount(uid: string): Promise<number> {
    const now = this.#clock.now();
    const [jobs, projects, uploads] = await Promise.all([
      this.#backend.list(scopeKey(uid, "jobs/")),
      this.#backend.list(scopeKey(uid, "projects/")),
      this.#store.uploadsSince(uid, 0),
    ]);
    const files = [...jobs, ...projects];
    const stored = new Map(files.map((file) => [file.key, file.size]));
    let total = files.reduce((sum, file) => sum + file.size, 0);
    for (const upload of uploads) {
      const whole = upload.uploadId.startsWith(WHOLE_UPLOAD);
      if (now - upload.startedAt > (whole ? UPLOAD_PRESIGN_SECONDS * 1000 : UPLOAD_DAYS_MS)) {
        await this.#store.removeUpload(upload.uploadId);
        continue;
      }
      if (whole && stored.get(upload.key) === upload.size) continue;
      total += upload.size;
    }
    await this.#store.setStoredBytes(uid, total);
    return total;
  }
}

/** S3 takes up to 5 TB in one object; rendr's parts go to 10,000 of them. */
function checkSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > 5 * 1024 * GB) throw new CloudError("invalid", "That isn't a file size rendr can upload.");
}
