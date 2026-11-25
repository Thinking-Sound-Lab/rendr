import { createHash } from "node:crypto";
import { createWriteStream, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListMultipartUploadsCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutBucketPolicyCommand,
  PutBucketTaggingCommand,
  PutObjectCommand,
  PutPublicAccessBlockCommand,
  UploadPartCommand,
  type BucketLocationConstraint,
  type LifecycleRule,
  type S3Client,
} from "@aws-sdk/client-s3";
import { GetCallerIdentityCommand, type STSClient } from "@aws-sdk/client-sts";

import { CloudError } from "../errors.ts";
import type { JobStorage, StoredFile } from "../machine.ts";
import { call, explainAwsError, JOB_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** Job files are deleted after this many days, so storage never piles up. */
const KEEP_DAYS = 7;
/** An upload of a project's file stopped part way can carry on for this many days; then its parts are deleted. */
const RESUME_DAYS = 7;
/** A file bigger than this goes up in parts of this size (or more, for S3's 10,000 parts), a few at a time. */
const PART_BYTES = 16 * 1024 * 1024;
const MAX_PARTS = 10_000;
const PARTS_AT_ONCE = 4;

/** Set on the bucket each time storage is prepared, so a bucket made by an older rendr gets new rules too. */
const LIFECYCLE: LifecycleRule[] = [
  {
    ID: "rendr-delete-old-jobs",
    Status: "Enabled",
    Filter: { Prefix: "jobs/" },
    Expiration: { Days: KEEP_DAYS },
    AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
  },
  {
    ID: "rendr-drop-abandoned-project-uploads",
    Status: "Enabled",
    Filter: { Prefix: "projects/" },
    AbortIncompleteMultipartUpload: { DaysAfterInitiation: RESUME_DAYS },
  },
];

/**
 * Render job files in one private S3 bucket per account and region, rendr-<account>-<region>. Machines
 * reach jobs/* and projects/* through the VPC's S3 gateway endpoint without credentials: the bucket
 * policy lets in requests from that endpoint only, which S3 counts as non-public, so Block Public Access
 * stays on. jobs/ expire after 7 days (renders, and model and LoRA jobs). projects/ are the scenes agents
 * build, and they stay.
 */
export class S3JobStorage implements JobStorage {
  #s3: S3Client;
  #sts: STSClient;
  #settings: AwsSettings;
  #account: Promise<string> | undefined;

  constructor(s3: S3Client, sts: STSClient, settings: AwsSettings) {
    this.#s3 = s3;
    this.#sts = sts;
    this.#settings = settings;
  }

  async prepare(routeId: string): Promise<string> {
    const { bucket, owner } = await this.#bucket();
    try {
      await this.#s3.send(new HeadBucketCommand({ Bucket: bucket, ExpectedBucketOwner: owner }));
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 403) {
        throw new CloudError("permission", `rendr's storage name ${bucket} belongs to another AWS account, so rendr won't use it.`);
      }
      if (status !== 404) throw error;
      await this.#create(bucket);
    }

    // Set every time: the endpoint can change, and this is the only statement rendr's bucket needs.
    const policy = {
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "RendrMachinesThroughTheirVpc",
          Effect: "Allow",
          Principal: "*",
          Action: ["s3:GetObject", "s3:PutObject"],
          Resource: [`arn:aws:s3:::${bucket}/jobs/*`, `arn:aws:s3:::${bucket}/projects/*`],
          Condition: { StringEquals: { "aws:SourceVpce": routeId } },
        },
        {
          Sid: "HttpsOnly",
          Effect: "Deny",
          Principal: "*",
          Action: "s3:*",
          Resource: [`arn:aws:s3:::${bucket}`, `arn:aws:s3:::${bucket}/*`],
          Condition: { Bool: { "aws:SecureTransport": "false" } },
        },
      ],
    };
    await call(this.#settings, "set S3 bucket policies", () =>
      this.#s3.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy), ExpectedBucketOwner: owner })),
    );
    await call(this.#settings, "configure S3 buckets", () =>
      this.#s3.send(new PutBucketLifecycleConfigurationCommand({ Bucket: bucket, LifecycleConfiguration: { Rules: LIFECYCLE }, ExpectedBucketOwner: owner })),
    );
    return `https://${bucket}.s3.${this.#settings.region}.amazonaws.com`;
  }

  /**
   * A small file goes up in one request. A big one goes up in parts, a few at a time, each with the SHA-256 of what was
   * read for it. With `resume`, a stopped upload's parts stay in S3, and the next upload of the file to the key lists
   * them and sends only those it doesn't find there with the same size and SHA-256: a file that changed since starts
   * again, and so does one whose listing S3 refuses (a login allowed to upload but not to list uploads). S3 deletes the
   * parts of an upload nobody finished after a few days (LIFECYCLE).
   */
  async upload(key: string, file: string, options: { signal?: AbortSignal; resume?: boolean } = {}): Promise<void> {
    const { bucket, owner } = await this.#bucket();
    const { signal } = options;
    const size = statSync(file).size;
    const partBytes = Math.max(PART_BYTES, Math.ceil(size / MAX_PARTS));
    const sizeOf = (part: number) => Math.min(partBytes, size - (part - 1) * partBytes);
    const handle = await open(file, "r");
    try {
      const read = (part: number) => readPart(handle, file, (part - 1) * partBytes, sizeOf(part));
      if (size <= partBytes) {
        const body = await read(1);
        await call(this.#settings, "upload to S3", () =>
          this.#s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ExpectedBucketOwner: owner }), { abortSignal: signal }),
        );
        return;
      }

      const count = Math.ceil(size / partBytes);
      let resumed: { uploadId: string; parts: SentPart[] } | undefined;
      if (options.resume) {
        // A part S3 has counts only if it's what this file has there now.
        const fits = async (part: SentPart) => part.number <= count && part.size === sizeOf(part.number) && part.sha256 === sha256(await read(part.number));
        try {
          resumed = await this.#resumable(bucket, owner, key, fits, signal);
        } catch (error) {
          signal?.throwIfAborted();
          void error; // Listing isn't needed to upload: start again.
        }
      }
      const sent = new Map<number, { etag: string; sha256: string }>(resumed?.parts.map((part) => [part.number, { etag: part.etag, sha256: part.sha256 }]));
      const uploadId =
        resumed?.uploadId ??
        (
          await call(this.#settings, "upload to S3", () =>
            this.#s3.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ChecksumAlgorithm: "SHA256", ExpectedBucketOwner: owner }), { abortSignal: signal }),
          )
        ).UploadId;
      if (!uploadId) throw new Error("S3 didn't start the upload");

      const queue = Array.from({ length: count }, (_, index) => index + 1).filter((part) => !sent.has(part));
      let failed = false;
      const worker = async () => {
        for (let part = queue.shift(); part !== undefined && !failed; part = queue.shift()) {
          try {
            signal?.throwIfAborted();
            const number = part;
            const body = await read(number);
            const sum = sha256(body);
            const result = await call(this.#settings, "upload to S3", () =>
              this.#s3.send(
                new UploadPartCommand({
                  Bucket: bucket,
                  Key: key,
                  UploadId: uploadId,
                  PartNumber: number,
                  Body: body,
                  ChecksumAlgorithm: "SHA256",
                  ChecksumSHA256: sum,
                  ExpectedBucketOwner: owner,
                }),
                { abortSignal: signal },
              ),
            );
            sent.set(number, { etag: result.ETag ?? "", sha256: sum });
          } catch (error) {
            failed = true; // The other workers stop taking parts: what's sent is kept for the next upload.
            throw error;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARTS_AT_ONCE, queue.length) }, worker));

      // Not stopped by the signal: finishing takes a moment, and an upload stopped here would start again next time.
      const parts = [...sent].sort(([a], [b]) => a - b).map(([PartNumber, part]) => ({ PartNumber, ETag: part.etag, ChecksumSHA256: part.sha256 }));
      await call(this.#settings, "upload to S3", () =>
        this.#s3.send(new CompleteMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts }, ExpectedBucketOwner: owner })),
      );
    } finally {
      await handle.close();
    }
  }

  /**
   * The newest unfinished upload of `key` whose parts all pass `fits`, with its parts. Others are left for S3 to delete
   * (LIFECYCLE): one may be another upload's that's still going.
   */
  async #resumable(
    bucket: string,
    owner: string,
    key: string,
    fits: (part: SentPart) => Promise<boolean>,
    signal: AbortSignal | undefined,
  ): Promise<{ uploadId: string; parts: SentPart[] } | undefined> {
    const listed = await call(this.#settings, "list S3 uploads", () =>
      this.#s3.send(new ListMultipartUploadsCommand({ Bucket: bucket, Prefix: key, ExpectedBucketOwner: owner }), { abortSignal: signal }),
    );
    const uploads = (listed.Uploads ?? [])
      .filter((upload) => upload.Key === key && upload.UploadId)
      .sort((a, b) => (b.Initiated?.getTime() ?? 0) - (a.Initiated?.getTime() ?? 0));
    for (const upload of uploads) {
      const parts: SentPart[] = [];
      let marker: string | undefined;
      do {
        const page = await call(this.#settings, "list S3 uploads", () =>
          this.#s3.send(new ListPartsCommand({ Bucket: bucket, Key: key, UploadId: upload.UploadId, PartNumberMarker: marker, ExpectedBucketOwner: owner }), {
            abortSignal: signal,
          }),
        );
        for (const part of page.Parts ?? []) {
          parts.push({ number: part.PartNumber ?? 0, etag: part.ETag ?? "", size: part.Size ?? -1, sha256: part.ChecksumSHA256 ?? "" });
        }
        marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
      } while (marker);
      let all = true;
      for (const part of parts) {
        signal?.throwIfAborted();
        if (!(await fits(part))) {
          all = false;
          break;
        }
      }
      if (all) return { uploadId: upload.UploadId!, parts };
    }
    return undefined;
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
      const text = (await result.Body?.transformToString("utf8")) ?? "";
      return { text, version: result.ETag ?? "", ...(result.LastModified ? { modified: result.LastModified } : {}) };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === "NoSuchKey" || name === "NoSuchBucket") return undefined;
      throw explainAwsError(error, this.#settings, "read from S3");
    }
  }

  /** S3's conditional write: If-Match on the ETag, or If-None-Match for a file that mustn't exist yet. */
  async writeIf(key: string, text: string, version: string | undefined): Promise<boolean> {
    const { bucket, owner } = await this.#bucket();
    const condition = version === undefined ? { IfNoneMatch: "*" } : { IfMatch: version };
    try {
      await this.#s3.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: text, ContentType: "text/plain; charset=utf-8", ExpectedBucketOwner: owner, ...condition }),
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

  async #create(bucket: string): Promise<void> {
    const { region } = this.#settings;
    await call(this.#settings, "create S3 buckets", () =>
      this.#s3.send(
        new CreateBucketCommand({
          Bucket: bucket,
          // us-east-1 is S3's default and refuses being named.
          CreateBucketConfiguration: region === "us-east-1" ? undefined : { LocationConstraint: region as BucketLocationConstraint },
        }),
      ),
    );
    await call(this.#settings, "configure S3 buckets", async () => {
      await this.#s3.send(
        new PutPublicAccessBlockCommand({
          Bucket: bucket,
          PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true },
        }),
      );
      await this.#s3.send(new PutBucketTaggingCommand({ Bucket: bucket, Tagging: { TagSet: [{ Key: TAGS.role, Value: JOB_ROLE }] } }));
    });
  }

  async #bucket(): Promise<{ bucket: string; owner: string }> {
    this.#account ??= call(this.#settings, "read your AWS account", () => this.#sts.send(new GetCallerIdentityCommand({}))).then(
      (identity) => {
        if (!identity.Account) throw new Error("AWS didn't say which account you're signed in to");
        return identity.Account;
      },
      (error: unknown) => {
        this.#account = undefined; // Try again next time, e.g. after signing in.
        throw error;
      },
    );
    const owner = await this.#account;
    return { bucket: `rendr-${owner}-${this.#settings.region}`, owner };
  }
}

/** A part of an unfinished upload, as S3 lists it. */
interface SentPart {
  number: number;
  etag: string;
  size: number;
  /** Base64, as S3 gives it. */
  sha256: string;
}

/** Base64, as S3 takes it. */
function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("base64");
}

/** `length` bytes of the file from `start`. */
async function readPart(handle: FileHandle, file: string, start: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  for (let done = 0; done < length; ) {
    const { bytesRead } = await handle.read(buffer, done, length - done, start + done);
    if (bytesRead === 0) throw new CloudError("invalid", `${file} got shorter while rendr was uploading it. Upload it again once it's saved.`);
    done += bytesRead;
  }
  return buffer;
}
