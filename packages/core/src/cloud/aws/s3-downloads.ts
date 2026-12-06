import { createReadStream, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { GetObjectCommand, PutBucketPolicyCommand, PutObjectCommand, PutPublicAccessBlockCommand, type S3Client } from "@aws-sdk/client-s3";
import type { STSClient } from "@aws-sdk/client-sts";

import { systemClock, type Clock } from "../clock.ts";
import { CloudError } from "../errors.ts";
import { AwsAccount, bucketExists, bucketRole, createBucket, isEmptyBucket, tagBucket } from "./s3-buckets.ts";
import { call, DOWNLOADS_ROLE, explainAwsError, TAGS, type AwsSettings } from "./session.ts";

/** Everything public in the bucket is under this folder, and only that. */
const FOLDER = "cli";
const SUMS = "SHA256SUMS.txt";
/**
 * S3 applies a change to a bucket's Block Public Access a moment after it answers, and until then refuses the
 * public-read policy: it's tried this many times, this far apart, before the account's own setting is blamed.
 */
const POLICY_TRIES = 6;
const POLICY_RETRY_MS = 5_000;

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
  /** The bucket is there, empty and untagged (a publish stopped between making and tagging it): it's tagged now. */
  adoptBucket: boolean;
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
  #settings: AwsSettings;
  #account: AwsAccount;
  #clock: Clock;

  constructor(s3: S3Client, sts: STSClient, settings: AwsSettings, clock: Clock = systemClock) {
    this.#s3 = s3;
    this.#settings = settings;
    this.#account = new AwsAccount(sts, settings);
    this.#clock = clock;
  }

  /** Reads only: what publishing `release` would create and upload. */
  async plan(release: CliRelease): Promise<DownloadsPlan> {
    const { bucket, owner } = await this.#bucket();
    const url = `https://${bucket}.s3.${this.#settings.region}.amazonaws.com/${FOLDER}`;
    const state = await this.#state(bucket, owner);
    const sums = readFileSync(join(release.dir, SUMS), "utf8");

    let current: string | undefined;
    let alreadyPublished = false;
    if (state === "ours") {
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
      createBucket: state === "missing",
      adoptBucket: state === "untagged-empty",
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
      await createBucket(this.#s3, plan.bucket, DOWNLOADS_ROLE, this.#settings);
    } else if (plan.adoptBucket) {
      onProgress(`Tagging ${plan.bucket} as rendr's downloads`);
      await tagBucket(this.#s3, plan.bucket, DOWNLOADS_ROLE, this.#settings);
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
    for (let attempt = 1; ; attempt++) {
      try {
        await this.#s3.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy), ExpectedBucketOwner: owner }));
        return;
      } catch (error) {
        if (!/BlockPublicPolicy|public policies are blocked/i.test(error instanceof Error ? error.message : String(error))) {
          throw explainAwsError(error, this.#settings, "set S3 bucket policies");
        }
        // The bucket's own setting may not have taken effect yet.
        if (attempt < POLICY_TRIES) {
          await this.#clock.sleep(POLICY_RETRY_MS);
          continue;
        }
        throw new CloudError(
          "permission",
          `S3 refuses to let installers download rendr from ${bucket}: Block Public Access is on. It's most likely on for the whole AWS account: in the S3 console, under "Block Public Access settings for this account", turn off the two settings about bucket policies, then publish again. If they're off already, publish again in a minute.`,
        );
      }
    }
  }

  /**
   * "missing", "ours" (tagged as rendr's downloads), or "untagged-empty": made by a publish that stopped before
   * tagging it, which the next publish takes over. Refuses any other bucket of that name.
   */
  async #state(bucket: string, owner: string): Promise<"missing" | "ours" | "untagged-empty"> {
    if (!(await bucketExists(this.#s3, bucket, owner, this.#settings))) return "missing";
    const role = await bucketRole(this.#s3, bucket, owner, this.#settings);
    if (role === DOWNLOADS_ROLE) return "ours";
    if (role === undefined && (await isEmptyBucket(this.#s3, bucket, owner, this.#settings))) return "untagged-empty";
    throw new CloudError("permission", `The S3 bucket ${bucket} isn't tagged ${TAGS.role}=${DOWNLOADS_ROLE} and has files in it, so rendr won't change it.`);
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
    const owner = await this.#account.id();
    return { bucket: `rendr-downloads-${owner}-${this.#settings.region}`, owner };
  }
}
