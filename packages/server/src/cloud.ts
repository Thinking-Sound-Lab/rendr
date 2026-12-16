import type { DefaultNetwork, IdleAlarm, ImageStore, JobStorage, SentPart, SetupMachines, SignedRequest } from "@rendr/core";

/*
 * What the GPU server needs from AWS, as interfaces, so tests run it against fakes (test/fakes.ts) and main.ts wires
 * AWS in (aws-cloud.ts). Keys here are full storage keys, already in the customer's folder (scopeKey).
 */

export type InstanceState = "pending" | "running" | "stopping" | "shutting-down" | "stopped" | "terminated";

/** A machine rendr started for a customer, as EC2 lists it, terminated ones included while EC2 still lists them. */
/** How long a presigned upload (a whole file, or a part) can be used. Whole-file reservations count until then. */
export const UPLOAD_PRESIGN_SECONDS = 3600;

export interface CloudInstance {
  id: string;
  type: string;
  state: InstanceState;
  launchedAt?: number;
  /** When it began shutting down, if EC2 says. */
  endedAt?: number;
  /** Its tags: the customer, rendr:role, rendr:job and rendr:launch. */
  userId?: string;
  role?: string;
  jobId?: string;
  launchId?: string;
}

export interface LaunchSpec {
  kind: "job" | "gpu";
  machineType: string;
  imageId: string;
  subnetId: string;
  firewallId: string;
  jobId?: string;
  /** With the storage preamble in it already. */
  startupScript: string;
  owner: string;
  /** EC2's idempotency token, and the rendr:launch tag. */
  launchId: string;
}

/** Storage as the server uses it: small files in and out, and presigned requests for bodies. */
export interface StorageBackend extends Pick<JobStorage, "readVersioned" | "write" | "list" | "remove"> {
  bucket: string;
  region: string;
  /** The file's size, or undefined if there's no such file. */
  size(key: string): Promise<number | undefined>;
  /** Unfinished uploads of exactly `key`, newest first, with their parts (a few at most). */
  unfinished(key: string): Promise<{ uploadId: string; parts: SentPart[] }[]>;
  startUpload(key: string): Promise<string>;
  completeUpload(key: string, uploadId: string, parts: { number: number; etag: string; sha256: string }[]): Promise<void>;
  /** Both values from the same object, for conditional replacement and quota accounting. */
  head(key: string): Promise<{ size: number; version: string } | undefined>;
  writeIf(key: string, body: string | Buffer, version: string | undefined): Promise<boolean>;
  /** A PUT of exactly `size` bytes to `key`. */
  presignPut(key: string, size: number): Promise<SignedRequest>;
  /** A PUT of one part, exactly `size` bytes with this SHA-256 (base64), sent as a signed header. */
  presignPart(key: string, uploadId: string, number: number, size: number, sha256: string): Promise<SignedRequest>;
  /** A GET of `key` from byte `from` on (the Range header signed with it when `from` > 0), good for a couple of minutes. */
  presignGet(key: string, from: number): Promise<SignedRequest>;
}

export interface TemporaryCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiration: number;
}

export interface ServerCloud {
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall" | "storageRoute">;
  setupMachines: Pick<SetupMachines, "find">;
  alarm: IdleAlarm;
  storage: StorageBackend;
  /** Every machine tagged with a customer, in any state EC2 still lists. */
  instances(): Promise<CloudInstance[]>;
  launch(spec: LaunchSpec): Promise<string>;
  terminate(id: string): Promise<void>;
  /** Storage credentials that reach only customer `uid`'s folders (the machine-storage role, tagged with them). */
  machineCredentials(uid: string, sessionName: string): Promise<TemporaryCredentials>;
}
