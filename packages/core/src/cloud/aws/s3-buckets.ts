import {
  CreateBucketCommand,
  GetBucketTaggingCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutBucketTaggingCommand,
  PutPublicAccessBlockCommand,
  type BucketLocationConstraint,
  type S3Client,
} from "@aws-sdk/client-s3";
import { GetCallerIdentityCommand, type STSClient } from "@aws-sdk/client-sts";

import { CloudError } from "../errors.ts";
import { call, explainAwsError, TAGS, type AwsSettings } from "./session.ts";

/** rendr's buckets: their names, and making them, for the job storage and the downloads alike. */

/** The AWS account rendr is signed in to, asked once and again after a failure (e.g. once signed in). */
export class AwsAccount {
  #sts: STSClient;
  #settings: AwsSettings;
  #account: Promise<string> | undefined;

  constructor(sts: STSClient, settings: AwsSettings) {
    this.#sts = sts;
    this.#settings = settings;
  }

  id(): Promise<string> {
    this.#account ??= call(this.#settings, "read your AWS account", () => this.#sts.send(new GetCallerIdentityCommand({}))).then(
      (identity) => {
        if (!identity.Account) throw new Error("AWS didn't say which account you're signed in to");
        return identity.Account;
      },
      (error: unknown) => {
        this.#account = undefined;
        throw error;
      },
    );
    return this.#account;
  }
}

/** False when there's no such bucket. Refuses a bucket of that name that another account owns. */
export async function bucketExists(s3: S3Client, bucket: string, owner: string, settings: AwsSettings): Promise<boolean> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket, ExpectedBucketOwner: owner }));
    return true;
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return false;
    if (status === 403) throw new CloudError("permission", `The S3 bucket name ${bucket} belongs to another AWS account, so rendr won't use it.`);
    throw explainAwsError(error, settings, "read S3 buckets");
  }
}

/**
 * Creates the bucket in the settings' region, blocks all public access to it, and then tags it with what it's for
 * (TAGS.role). The block comes before the tag, so a bucket whose tagging failed is private all the same; the
 * downloads bucket opens what it shares only once it's tagged (S3Downloads).
 */
export async function createBucket(s3: S3Client, bucket: string, role: string, settings: AwsSettings): Promise<void> {
  await call(settings, "create S3 buckets", () =>
    s3.send(
      new CreateBucketCommand({
        Bucket: bucket,
        // us-east-1 is S3's default and refuses being named.
        CreateBucketConfiguration: settings.region === "us-east-1" ? undefined : { LocationConstraint: settings.region as BucketLocationConstraint },
      }),
    ),
  );
  await call(settings, "configure S3 buckets", () =>
    s3.send(
      new PutPublicAccessBlockCommand({
        Bucket: bucket,
        PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true },
      }),
    ),
  );
  await tagBucket(s3, bucket, role, settings);
}

export async function tagBucket(s3: S3Client, bucket: string, role: string, settings: AwsSettings): Promise<void> {
  await call(settings, "tag S3 buckets", () => s3.send(new PutBucketTaggingCommand({ Bucket: bucket, Tagging: { TagSet: [{ Key: TAGS.role, Value: role }] } })));
}

/** The bucket's TAGS.role, or undefined when it has none. */
export async function bucketRole(s3: S3Client, bucket: string, owner: string, settings: AwsSettings): Promise<string | undefined> {
  try {
    const tags = await s3.send(new GetBucketTaggingCommand({ Bucket: bucket, ExpectedBucketOwner: owner }));
    return tags.TagSet?.find((tag) => tag.Key === TAGS.role)?.Value;
  } catch (error) {
    if ((error as { name?: string }).name === "NoSuchTagSet") return undefined;
    throw explainAwsError(error, settings, "read S3 bucket tags");
  }
}

export async function isEmptyBucket(s3: S3Client, bucket: string, owner: string, settings: AwsSettings): Promise<boolean> {
  const listed = await call(settings, "list S3 buckets' files", () => s3.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1, ExpectedBucketOwner: owner })));
  return (listed.KeyCount ?? 0) === 0;
}
