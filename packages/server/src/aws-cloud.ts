import { CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import { DescribeInstancesCommand, EC2Client, type Instance } from "@aws-sdk/client-ec2";
import {
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListMultipartUploadsCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AssumeRoleCommand, STSClient } from "@aws-sdk/client-sts";
import {
  call,
  clientOptions,
  CloudWatchIdleAlarm,
  DefaultVpc,
  Ec2Images,
  Ec2JobMachines,
  Ec2RenderMachines,
  Ec2SetupMachines,
  S3JobStorage,
  TAGS,
  terminate,
  type AwsSettings,
} from "@rendr/core/aws";
import type { SentPart, SignedRequest } from "@rendr/core";

import { UPLOAD_PRESIGN_SECONDS, type CloudInstance, type InstanceState, type ServerCloud, type StorageBackend, type TemporaryCredentials } from "./cloud.ts";
import { MAX_READ_BYTES } from "./server.ts";
import type { ServerSettings } from "./settings.ts";

/** Presigned uploads last an hour: long enough for a slow part, short enough not to matter if one leaks. */
const PRESIGN_SECONDS = UPLOAD_PRESIGN_SECONDS;
/**
 * Presigned downloads last two minutes. S3 checks the time only when a download starts, so a slow one carries on;
 * a short life keeps an address from being fetched again and again past the allowance it was counted against.
 */
const GET_PRESIGN_SECONDS = 120;
/** Machine storage credentials: an hour, the most AWS gives a role assumed by a role. */
const CREDENTIAL_SECONDS = 3600;
/** The newest few unfinished uploads of a key are enough to resume from. */
const UPLOADS_TO_RESUME = 3;

/**
 * rendr's AWS account, for the GPU server: the core adapters (`@rendr/core/aws`) on the server's own role (the ECS task
 * role; no keys anywhere), plus what only the server does: presigning, the listing of every customer's machines, and
 * customers' storage credentials.
 */
export function awsCloud(settings: ServerSettings): ServerCloud {
  const aws: AwsSettings = { region: settings.region };
  const options = clientOptions(aws);
  const ec2 = new EC2Client(options);
  // Checksums only where S3 needs them, so presigned requests carry just the headers they were signed with.
  const s3 = new S3Client({ ...options, requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" });
  const sts = new STSClient(options);
  return {
    images: new Ec2Images(ec2, aws),
    network: new DefaultVpc(ec2, aws),
    setupMachines: new Ec2SetupMachines(ec2, aws),
    alarm: new CloudWatchIdleAlarm(new CloudWatchClient(options), ec2, aws),
    storage: new S3Backend(s3, new S3JobStorage(s3, sts, aws, { bucket: settings.bucket, maxReadBytes: MAX_READ_BYTES }), settings),
    instances: () => customerInstances(ec2, aws),
    async launch(spec) {
      const base = { machineType: spec.machineType, imageId: spec.imageId, subnetId: spec.subnetId, firewallId: spec.firewallId };
      if (spec.kind === "job") {
        return new Ec2JobMachines(ec2, aws, { owner: spec.owner }).launch({ ...base, jobId: spec.jobId!, startupScript: spec.startupScript }, spec.launchId);
      }
      return new Ec2RenderMachines(ec2, aws, { owner: spec.owner }).launch(base, spec.startupScript, spec.launchId);
    },
    terminate: (id) => terminate(ec2, aws, id),
    async machineCredentials(uid, sessionName): Promise<TemporaryCredentials> {
      const result = await call(aws, "make machine credentials", () =>
        sts.send(
          new AssumeRoleCommand({
            RoleArn: settings.machineRoleArn,
            RoleSessionName: sessionName.slice(0, 64),
            DurationSeconds: CREDENTIAL_SECONDS,
            // The machine-storage role's policy reaches only the folders named by this tag (packages/infra).
            Tags: [{ Key: "rendr-user", Value: uid }],
          }),
        ),
      );
      const credentials = result.Credentials;
      if (!credentials?.AccessKeyId || !credentials.SecretAccessKey || !credentials.SessionToken || !credentials.Expiration) {
        throw new Error("STS answered without credentials");
      }
      return {
        accessKeyId: credentials.AccessKeyId,
        secretAccessKey: credentials.SecretAccessKey,
        sessionToken: credentials.SessionToken,
        expiration: credentials.Expiration.getTime(),
      };
    },
  };
}

/** Every instance tagged with a customer, whatever its state (EC2 lists a terminated one for about an hour). */
async function customerInstances(ec2: EC2Client, aws: AwsSettings): Promise<CloudInstance[]> {
  const instances: Instance[] = [];
  let token: string | undefined;
  do {
    const page = await call(aws, "list EC2 machines", () =>
      ec2.send(new DescribeInstancesCommand({ Filters: [{ Name: "tag-key", Values: [TAGS.user] }], MaxResults: 1000, NextToken: token })),
    );
    for (const reservation of page.Reservations ?? []) instances.push(...(reservation.Instances ?? []));
    token = page.NextToken;
  } while (token);
  return instances.flatMap((instance) => {
    if (!instance.InstanceId) return [];
    const tag = (key: string) => instance.Tags?.find((one) => one.Key === key)?.Value;
    const state = (instance.State?.Name ?? "terminated") as InstanceState;
    return [
      {
        id: instance.InstanceId,
        type: instance.InstanceType ?? "unknown",
        state,
        launchedAt: instance.LaunchTime?.getTime(),
        endedAt: state === "shutting-down" || state === "terminated" ? transitionTime(instance.StateTransitionReason) : undefined,
        userId: tag(TAGS.user),
        role: tag(TAGS.role),
        jobId: tag(TAGS.job),
        launchId: tag(TAGS.launch),
      },
    ];
  });
}

/** "User initiated (2026-12-08 10:00:00 GMT)" gives that time. */
function transitionTime(reason: string | undefined): number | undefined {
  const match = /\((\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) GMT\)/.exec(reason ?? "");
  return match ? Date.parse(`${match[1]}T${match[2]}Z`) : undefined;
}

/** rendr's data bucket, as the server uses it. */
class S3Backend implements StorageBackend {
  readonly bucket: string;
  readonly region: string;
  #s3: S3Client;
  #files: S3JobStorage;
  #aws: AwsSettings;

  constructor(s3: S3Client, files: S3JobStorage, settings: ServerSettings) {
    this.#s3 = s3;
    this.#files = files;
    this.bucket = settings.bucket;
    this.region = settings.region;
    this.#aws = { region: settings.region };
  }

  readVersioned(key: string) {
    return this.#files.readVersioned(key);
  }

  write(key: string, text: string) {
    return this.#files.write(key, text);
  }

  writeIf(key: string, body: string | Buffer, version: string | undefined) {
    return this.#files.writeIf(key, body, version);
  }

  list(prefix: string) {
    return this.#files.list(prefix);
  }

  remove(keys: string[]) {
    return this.#files.remove(keys);
  }

  async size(key: string): Promise<number | undefined> {
    return (await this.head(key))?.size;
  }

  async head(key: string) {
    try {
      const { ContentLength, ETag } = await this.#s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!ETag || ContentLength === undefined) throw new Error("Missing S3 object metadata.");
      return { size: ContentLength, version: ETag };
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return undefined;
      throw error;
    }
  }

  async unfinished(key: string): Promise<{ uploadId: string; parts: SentPart[] }[]> {
    const listed = await call(this.#aws, "list S3 uploads", () => this.#s3.send(new ListMultipartUploadsCommand({ Bucket: this.bucket, Prefix: key })));
    const uploads = (listed.Uploads ?? [])
      .filter((upload) => upload.Key === key && upload.UploadId)
      .sort((a, b) => (b.Initiated?.getTime() ?? 0) - (a.Initiated?.getTime() ?? 0))
      .slice(0, UPLOADS_TO_RESUME);
    return Promise.all(
      uploads.map(async (upload) => {
        const parts: SentPart[] = [];
        let marker: string | undefined;
        do {
          const page = await call(this.#aws, "list S3 uploads", () =>
            this.#s3.send(new ListPartsCommand({ Bucket: this.bucket, Key: key, UploadId: upload.UploadId, PartNumberMarker: marker })),
          );
          for (const part of page.Parts ?? []) parts.push({ number: part.PartNumber ?? 0, etag: part.ETag ?? "", size: part.Size ?? -1, sha256: part.ChecksumSHA256 ?? "" });
          marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
        } while (marker);
        return { uploadId: upload.UploadId!, parts };
      }),
    );
  }

  async startUpload(key: string): Promise<string> {
    const started = await call(this.#aws, "upload to S3", () =>
      this.#s3.send(new CreateMultipartUploadCommand({ Bucket: this.bucket, Key: key, ChecksumAlgorithm: "SHA256" })),
    );
    if (!started.UploadId) throw new Error("S3 didn't start the upload");
    return started.UploadId;
  }

  async completeUpload(key: string, uploadId: string, parts: { number: number; etag: string; sha256: string }[]): Promise<void> {
    const list = parts.map((part) => ({ PartNumber: part.number, ETag: part.etag, ChecksumSHA256: part.sha256 }));
    await call(this.#aws, "upload to S3", () =>
      this.#s3.send(new CompleteMultipartUploadCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: list } })),
    );
  }

  async presignPut(key: string, size: number): Promise<SignedRequest> {
    const url = await getSignedUrl(this.#s3, new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentLength: size }), {
      expiresIn: PRESIGN_SECONDS,
      signableHeaders: new Set(["content-length"]),
    });
    return { url, headers: { "content-length": String(size) } };
  }

  async presignPart(key: string, uploadId: string, number: number, size: number, sha256: string): Promise<SignedRequest> {
    const command = new UploadPartCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId, PartNumber: number, ContentLength: size, ChecksumSHA256: sha256 });
    // The checksum travels as a signed header, not in the address, so S3 keeps it with the part and lists it for resume.
    const url = await getSignedUrl(this.#s3, command, {
      expiresIn: PRESIGN_SECONDS,
      signableHeaders: new Set(["content-length", "x-amz-checksum-sha256"]),
      unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
    });
    return { url, headers: { "content-length": String(size), "x-amz-checksum-sha256": sha256 } };
  }

  async presignGet(key: string, from: number): Promise<SignedRequest> {
    // Signed for the range the download was counted from, so the same address can't fetch the whole file instead.
    const range = from > 0 ? `bytes=${from}-` : undefined;
    const url = await getSignedUrl(this.#s3, new GetObjectCommand({ Bucket: this.bucket, Key: key, ...(range ? { Range: range } : {}) }), {
      expiresIn: GET_PRESIGN_SECONDS,
      ...(range ? { signableHeaders: new Set(["range"]) } : {}),
    });
    return { url, headers: range ? { range } : {} };
  }
}
