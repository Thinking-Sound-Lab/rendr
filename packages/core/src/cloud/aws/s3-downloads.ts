import { createReadStream, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  CreateBucketCommand,
  GetBucketTaggingCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutBucketTaggingCommand,
  PutObjectCommand,
  PutPublicAccessBlockCommand,
  type BucketLocationConstraint,
  type S3Client,
} from "@aws-sdk/client-s3";
import { GetCallerIdentityCommand, type STSClient } from "@aws-sdk/client-sts";

import { CloudError } from "../errors.ts";
import { call, DOWNLOADS_ROLE, explainAwsError, TAGS, type AwsSettings } from "./session.ts";

/** Everything public in the bucket is under this folder, and only that. */
const FOLDER = "cli";
const SUMS = "SHA256SUMS.txt";

/** A build of the rendr command, as packages/cli/scripts/build.ts leaves it in dist/. */
export interface CliRelease {
  version: string;
  /** The folder holding the archives and SHA256SUMS.txt. */
  dir: string;
  /** The archives SHA256SUMS.txt lists. */
  archives: string[];
}

export interface DownloadsPlan {
  bucket: string;
  /** What the website's RENDR_DOWNLOAD_URL is set to: the folder its installer reads. */
  url: string;
  createBucket: boolean;
  /** The version installers get now, if any. */
  current?: string;
  /** This version is published already, with the same files: only `latest` is written. */
  alreadyPublished: boolean;
  /** What would be uploaded, in order. `latest` is last, so installers never see a version before its files. */
  uploads: Array<{ key: string; bytes: number }>;
}

/**
 * Where `curl <site>/install | sh` downloads the rendr command: a bucket of its own, rendr-downloads-<account>-
 * <region>, from which anyone may read cli/* and nothing else. It's separate from the job storage, which stays
 * private. A version's files never change once published (they're cached for a year); `cli/latest` names the
 * version installers get.
 */
export class S3Downloads {
  #s3: S3Client;
  #sts: STSClient;
  #settings: AwsSettings;

  constructor(s3: S3Client, sts: STSClient, settings: AwsSettings) {
    this.#s3 = s3;
    this.#sts = sts;
    this.#settings = settings;
  }

  /** Reads only: what publishing `release` would create and upload. */
  async plan(release: CliRelease): Promise<DownloadsPlan> {
    const { bucket, owner } = await this.#bucket();
    const url = `https://${bucket}.s3.${this.#settings.region}.amazonaws.com/${FOLDER}`;
    const exists = await this.#exists(bucket, owner);
    const sums = readFileSync(join(release.dir, SUMS), "utf8");

    let current: string | undefined;
    let alreadyPublished = false;
    if (exists) {
      current = (await this.#read(bucket, owner, `${FOLDER}/latest`))?.trim();
      const published = await this.#read(bucket, owner, `${FOLDER}/${release.version}/${SUMS}`);
      if (published !== undefined && published !== sums) {
        throw new CloudError(
          "invalid",
          `rendr ${release.version} is already published with other files, and published files never change. Raise the version in packages/cli/package.json and build again.`,
        );
      }
      alreadyPublished = published !== undefined;
    }

    const files = alreadyPublished ? [] : [...release.archives, SUMS];
    return {
      bucket,
      url,
      createBucket: !exists,
      current,
      alreadyPublished,
      uploads: [
        ...files.map((name) => ({ key: `${FOLDER}/${release.version}/${name}`, bytes: statSync(join(release.dir, name)).size })),
        { key: `${FOLDER}/latest`, bytes: Buffer.byteLength(`${release.version}\n`) },
      ],
    };
  }

  /** Makes the bucket if needed, lets anyone read cli/*, uploads the release, and then points `latest` at it. */
  async publish(release: CliRelease, onProgress: (message: string) => void = () => {}): Promise<DownloadsPlan> {
    const plan = await this.plan(release);
    const { owner } = await this.#bucket();
    if (plan.createBucket) {
      onProgress(`Creating ${plan.bucket}`);
      await this.#create(plan.bucket);
    }
    await this.#allowPublicReads(plan.bucket, owner);

    for (const { key, bytes } of plan.uploads) {
      onProgress(`Uploading ${key} (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
      const name = key.slice(key.lastIndexOf("/") + 1);
      const latest = key === `${FOLDER}/latest`;
      await call(this.#settings, "upload to S3", () =>
        this.#s3.send(
          new PutObjectCommand({
            Bucket: plan.bucket,
            Key: key,
            Body: latest ? `${release.version}\n` : createReadStream(join(release.dir, name)),
            ContentLength: bytes,
            ContentType: name.endsWith(".tar.gz") ? "application/gzip" : "text/plain; charset=utf-8",
            CacheControl: latest ? "no-cache" : "public, max-age=31536000, immutable",
            ExpectedBucketOwner: owner,
          }),
        ),
      );
    }
    return plan;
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
    await call(this.#settings, "tag S3 buckets", () =>
      this.#s3.send(new PutBucketTaggingCommand({ Bucket: bucket, Tagging: { TagSet: [{ Key: TAGS.role, Value: DOWNLOADS_ROLE }] } })),
    );
  }

  /** Set on every publish, so the bucket's rules are always these: anyone reads cli/*, over HTTPS; nothing else. */
  async #allowPublicReads(bucket: string, owner: string): Promise<void> {
    await call(this.#settings, "configure S3 buckets", () =>
      this.#s3.send(
        new PutPublicAccessBlockCommand({
          Bucket: bucket,
          // Public reads come only from the policy below: ACLs stay blocked.
          PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: false, RestrictPublicBuckets: false },
          ExpectedBucketOwner: owner,
        }),
      ),
    );
    const policy = {
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "AnyoneDownloadsTheRendrCommand",
          Effect: "Allow",
          Principal: "*",
          Action: "s3:GetObject",
          Resource: `arn:aws:s3:::${bucket}/${FOLDER}/*`,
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
    try {
      await this.#s3.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy), ExpectedBucketOwner: owner }));
    } catch (error) {
      if (/BlockPublicPolicy|public policies are blocked/i.test(error instanceof Error ? error.message : String(error))) {
        throw new CloudError(
          "permission",
          `This AWS account blocks public S3 buckets, so ${bucket} can't let installers download rendr. In the S3 console, under "Block Public Access settings for this account", turn off the two settings about bucket policies, then publish again.`,
        );
      }
      throw explainAwsError(error, this.#settings, "set S3 bucket policies");
    }
  }

  /** False when there's no such bucket. Refuses a bucket of that name that isn't rendr's downloads. */
  async #exists(bucket: string, owner: string): Promise<boolean> {
    try {
      await this.#s3.send(new HeadBucketCommand({ Bucket: bucket, ExpectedBucketOwner: owner }));
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return false;
      if (status === 403) throw new CloudError("permission", `The S3 bucket name ${bucket} belongs to another AWS account, so rendr won't use it.`);
      throw explainAwsError(error, this.#settings, "read S3 buckets");
    }
    let role: string | undefined;
    try {
      const tags = await this.#s3.send(new GetBucketTaggingCommand({ Bucket: bucket, ExpectedBucketOwner: owner }));
      role = tags.TagSet?.find((tag) => tag.Key === TAGS.role)?.Value;
    } catch (error) {
      if ((error as { name?: string }).name !== "NoSuchTagSet") throw explainAwsError(error, this.#settings, "read S3 bucket tags");
    }
    if (role !== DOWNLOADS_ROLE) {
      throw new CloudError("permission", `The S3 bucket ${bucket} isn't tagged ${TAGS.role}=${DOWNLOADS_ROLE}, so rendr won't change it.`);
    }
    return true;
  }

  /** The object's text, or undefined when there's none. */
  async #read(bucket: string, owner: string, key: string): Promise<string | undefined> {
    try {
      const result = await this.#s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, ExpectedBucketOwner: owner }));
      return await result.Body?.transformToString();
    } catch (error) {
      if ((error as { name?: string }).name === "NoSuchKey") return undefined;
      throw explainAwsError(error, this.#settings, "read from S3");
    }
  }

  async #bucket(): Promise<{ bucket: string; owner: string }> {
    const identity = await call(this.#settings, "read your AWS account", () => this.#sts.send(new GetCallerIdentityCommand({})));
    if (!identity.Account) throw new Error("AWS didn't say which account you're signed in to");
    return { bucket: `rendr-downloads-${identity.Account}-${this.#settings.region}`, owner: identity.Account };
  }
}
