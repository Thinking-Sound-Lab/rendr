import { createWriteStream, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListMultipartUploadsCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  PutObjectCommand,
  UploadPartCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import type { STSClient } from "@aws-sdk/client-sts";

import { CloudError } from "../errors.ts";
import type { JobStorage, StoredFile } from "../machine.ts";
import { uploadInParts, type SentPart, type UploadTransport } from "../upload.ts";
import { AwsAccount, bucketExists } from "./s3-buckets.ts";
import { call, explainAwsError, type AwsSettings } from "./session.ts";

export interface S3JobStorageOptions {
  /** The bucket. Without it, rendr-<account>-<region>. */
  bucket?: string;
  /** `read`/`readVersioned` refuse a file bigger than this, without reading it. */
  maxReadBytes?: number;
}

/**
 * Job and project files in one private S3 bucket. On rendr's GPU server this is rendr-data-<account>-<region>, which
 * packages/infra makes with its policy and lifecycle rules (jobs/ expire after 7 days; projects/ stay). Nothing here
 * changes a bucket's policy or rules: an older rendr did, letting machines in without signing, and this way nothing
 * running with rendr's AWS login can put that back. Machines reach their own customer's files through the storage
 * proxy on each machine (../storage-proxy.ts), signed.
 */
export class S3JobStorage implements JobStorage {
  #s3: S3Client;
  #settings: AwsSettings;
  #account: AwsAccount;
  #options: S3JobStorageOptions;

  constructor(s3: S3Client, sts: STSClient, settings: AwsSettings, options: S3JobStorageOptions = {}) {
    this.#s3 = s3;
    this.#settings = settings;
    this.#account = new AwsAccount(sts, settings);
    this.#options = options;
  }

  /** Checks the bucket is there and returns its address. It never creates one: packages/infra does. */
  async prepare(_routeId: string): Promise<string> {
    const { bucket, owner } = await this.#bucket();
    if (!(await bucketExists(this.#s3, bucket, owner, this.#settings))) {
      throw new CloudError("not-set-up", `rendr's storage bucket ${bucket} is missing. packages/infra creates it (\`cdk deploy\`).`);
    }
    return `https://${bucket}.s3.${this.#settings.region}.amazonaws.com`;
  }

  /** In parts when it's big, resumable with `resume` (see ../upload.ts). */
  async upload(key: string, file: string, options: { signal?: AbortSignal; resume?: boolean } = {}): Promise<void> {
    const { bucket, owner } = await this.#bucket();
    await uploadInParts(file, () => this.#transport(bucket, owner, key), options);
  }

  /** One upload to `key`, straight to S3. S3 deletes the parts of an upload nobody finished after a few days. */
  #transport(bucket: string, owner: string, key: string): UploadTransport {
    const settings = this.#settings;
    const s3 = this.#s3;
    const base = { Bucket: bucket, Key: key, ExpectedBucketOwner: owner };
    return {
      async putWhole(body, signal) {
        await call(settings, "upload to S3", () => s3.send(new PutObjectCommand({ ...base, Body: body }), { abortSignal: signal }));
      },
      async unfinished(signal) {
        const listed = await call(settings, "list S3 uploads", () =>
          s3.send(new ListMultipartUploadsCommand({ Bucket: bucket, Prefix: key, ExpectedBucketOwner: owner }), { abortSignal: signal }),
        );
        return (listed.Uploads ?? [])
          .filter((upload) => upload.Key === key && upload.UploadId)
          .sort((a, b) => (b.Initiated?.getTime() ?? 0) - (a.Initiated?.getTime() ?? 0))
          .map((upload) => ({ uploadId: upload.UploadId!, parts: (partsSignal?: AbortSignal) => listParts(s3, settings, { ...base, UploadId: upload.UploadId! }, partsSignal) }));
      },
      async start(signal) {
        const started = await call(settings, "upload to S3", () =>
          s3.send(new CreateMultipartUploadCommand({ ...base, ChecksumAlgorithm: "SHA256" }), { abortSignal: signal }),
        );
        if (!started.UploadId) throw new Error("S3 didn't start the upload");
        return started.UploadId;
      },
      async putPart(uploadId, number, body, sha256, signal) {
        const result = await call(settings, "upload to S3", () =>
          s3.send(
            new UploadPartCommand({ ...base, UploadId: uploadId, PartNumber: number, Body: body, ChecksumAlgorithm: "SHA256", ChecksumSHA256: sha256 }),
            { abortSignal: signal },
          ),
        );
        return result.ETag ?? "";
      },
      async complete(uploadId, parts) {
        const list = parts.map((part) => ({ PartNumber: part.number, ETag: part.etag, ChecksumSHA256: part.sha256 }));
        await call(settings, "upload to S3", () =>
          s3.send(new CompleteMultipartUploadCommand({ ...base, UploadId: uploadId, MultipartUpload: { Parts: list } })),
        );
      },
    };
  }

  async write(key: string, text: string): Promise<void> {
    const { bucket, owner } = await this.#bucket();
    await call(this.#settings, "upload to S3", () =>
      this.#s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: text, ContentType: "text/plain; charset=utf-8", ExpectedBucketOwner: owner })),
    );
  }

  async read(key: string): Promise<string | undefined> {
    return (await this.readVersioned(key))?.text;
  }

  async readVersioned(key: string): Promise<{ text: string; version: string; modified?: Date } | undefined> {
    const { bucket, owner } = await this.#bucket();
    try {
      const result = await this.#s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, ExpectedBucketOwner: owner }));
      const limit = this.#options.maxReadBytes;
      if (limit !== undefined && (result.ContentLength ?? 0) > limit) {
        (result.Body as Readable | undefined)?.destroy?.();
        throw new CloudError("invalid", `${key} is too big to read here (${result.ContentLength} bytes). Download it instead.`);
      }
      const text = (await result.Body?.transformToString("utf8")) ?? "";
      return { text, version: result.ETag ?? "", ...(result.LastModified ? { modified: result.LastModified } : {}) };
    } catch (error) {
      if (error instanceof CloudError) throw error;
      const name = (error as { name?: string }).name;
      if (name === "NoSuchKey" || name === "NoSuchBucket") return undefined;
      throw explainAwsError(error, this.#settings, "read from S3");
    }
  }

  /** S3's conditional write: If-Match on the ETag, or If-None-Match for a file that mustn't exist yet. */
  async writeIf(key: string, body: string | Buffer, version: string | undefined): Promise<boolean> {
    const { bucket, owner } = await this.#bucket();
    const contentType = typeof body === "string" ? "text/plain; charset=utf-8" : "application/octet-stream";
    const condition = version === undefined ? { IfNoneMatch: "*" } : { IfMatch: version };
    try {
      await this.#s3.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, ExpectedBucketOwner: owner, ...condition }),
      );
      return true;
    } catch (error) {
      // 412: the file changed (or exists). 409: another conditional write to it was under way at the same time.
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 412 || status === 409) return false;
      throw explainAwsError(error, this.#settings, "upload to S3");
    }
  }

  async list(prefix: string): Promise<StoredFile[]> {
    const { bucket, owner } = await this.#bucket();
    const files: StoredFile[] = [];
    let token: string | undefined;
    do {
      const page = await call(this.#settings, "list S3 files", () =>
        this.#s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token, ExpectedBucketOwner: owner })),
      );
      for (const object of page.Contents ?? []) {
        if (object.Key) files.push({ key: object.Key, size: object.Size ?? 0, ...(object.LastModified ? { modified: object.LastModified } : {}) });
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return files;
  }

  async remove(keys: string[]): Promise<void> {
    const { bucket, owner } = await this.#bucket();
    // S3 deletes up to 1,000 at once.
    for (let at = 0; at < keys.length; at += 1000) {
      const batch = keys.slice(at, at + 1000);
      const result = await call(this.#settings, "delete from S3", () =>
        this.#s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true }, ExpectedBucketOwner: owner })),
      );
      const [first] = result.Errors ?? [];
      if (first) throw new CloudError("permission", `S3 didn't delete ${first.Key}: ${first.Message ?? first.Code ?? "unknown error"}`);
    }
  }

  async download(key: string, file: string, options: { signal?: AbortSignal } = {}): Promise<void> {
    const { bucket, owner } = await this.#bucket();
    // Written beside the target, then renamed, so a half-downloaded frame never looks finished. The ETag beside it
    // says which version of the file it holds the start of, so a stopped download carries on only on the same one.
    const partial = `${file}.part`;
    const version = `${file}.part.etag`;
    const from = existsSync(partial) && existsSync(version) ? statSync(partial).size : 0;
    const resume = from > 0 ? { Range: `bytes=${from}-`, IfMatch: readFileSync(version, "utf8") } : {};
    let result;
    try {
      result = await call(this.#settings, "download from S3", () =>
        this.#s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, ExpectedBucketOwner: owner, ...resume }), { abortSignal: options.signal }),
      );
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      // 412: the file changed since the part was downloaded. 416: the part is already all of it, or more.
      if (from > 0 && (status === 412 || status === 416)) {
        rmSync(partial, { force: true });
        rmSync(version, { force: true });
        return this.download(key, file, options);
      }
      throw error;
    }
    if (from === 0) writeFileSync(version, result.ETag ?? "");
    await pipeline(result.Body as Readable, createWriteStream(partial, { flags: from > 0 ? "a" : "w" }), { signal: options.signal });
    renameSync(partial, file);
    rmSync(version, { force: true });
  }

  async #bucket(): Promise<{ bucket: string; owner: string }> {
    const owner = await this.#account.id();
    return { bucket: this.#options.bucket ?? `rendr-${owner}-${this.#settings.region}`, owner };
  }
}

/** Every part of one unfinished upload, as S3 lists them. */
async function listParts(
  s3: S3Client,
  settings: AwsSettings,
  upload: { Bucket: string; Key: string; UploadId: string; ExpectedBucketOwner: string },
  signal: AbortSignal | undefined,
): Promise<SentPart[]> {
  const parts: SentPart[] = [];
  let marker: string | undefined;
  do {
    const page = await call(settings, "list S3 uploads", () => s3.send(new ListPartsCommand({ ...upload, PartNumberMarker: marker }), { abortSignal: signal }));
    for (const part of page.Parts ?? []) {
      parts.push({ number: part.PartNumber ?? 0, etag: part.ETag ?? "", size: part.Size ?? -1, sha256: part.ChecksumSHA256 ?? "" });
    }
    marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
  } while (marker);
  return parts;
}
