import { createReadStream, createWriteStream, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutBucketLifecycleConfigurationCommand,
  PutBucketPolicyCommand,
  PutBucketTaggingCommand,
  PutObjectCommand,
  PutPublicAccessBlockCommand,
  type BucketLocationConstraint,
  type S3Client,
} from "@aws-sdk/client-s3";
import { GetCallerIdentityCommand, type STSClient } from "@aws-sdk/client-sts";
import { Upload } from "@aws-sdk/lib-storage";

import { CloudError } from "../errors.ts";
import type { JobStorage, StoredFile } from "../machine.ts";
import { call, explainAwsError, JOB_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** Job files are deleted after this many days, so storage never piles up. */
const KEEP_DAYS = 7;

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
    return `https://${bucket}.s3.${this.#settings.region}.amazonaws.com`;
  }

  async upload(key: string, file: string): Promise<void> {
    const { bucket, owner } = await this.#bucket();
    // Splits big scenes into parts, uploaded in parallel and retried on their own.
    const upload = new Upload({ client: this.#s3, params: { Bucket: bucket, Key: key, Body: createReadStream(file), ExpectedBucketOwner: owner } });
    await call(this.#settings, "upload to S3", () => upload.done());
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
      await this.#s3.send(
        new PutBucketLifecycleConfigurationCommand({
          Bucket: bucket,
          LifecycleConfiguration: {
            Rules: [
              {
                ID: "rendr-delete-old-jobs",
                Status: "Enabled",
                Filter: { Prefix: "jobs/" },
                Expiration: { Days: KEEP_DAYS },
                AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
              },
            ],
          },
        }),
      );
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
