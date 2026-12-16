import { createHash, randomUUID } from "node:crypto";

import { IMAGE_VERSION, type GpuImage, type Placement, type SentPart, type SignedRequest, type StoredFile } from "@rendr/core";

import type { CloudInstance, LaunchSpec, ServerCloud, StorageBackend, TemporaryCredentials } from "../src/cloud.ts";
import { FakeAlarm, type FakeClock } from "../../core/test/cloud/fakes.ts";

/*
 * rendr's AWS account as the GPU server sees it, in memory: machines that start and terminate, and a bucket whose
 * presigned requests go to `s3Fetch`, which acts as S3 does for them (sizes, part checksums, ranges, ETags), so tests can
 * send real uploads and downloads through the server's presigning.
 */

export const PLACEMENTS: Placement[] = [
  { networkId: "vpc-1", subnetId: "subnet-a", zone: "us-east-1a" },
  { networkId: "vpc-1", subnetId: "subnet-b", zone: "us-east-1b" },
];

const S3 = "https://s3.test";

interface StoredObject {
  body: Buffer;
  etag: string;
  modified: Date;
}

interface Upload {
  key: string;
  initiated: number;
  parts: Map<number, { body: Buffer; etag: string; sha256: string }>;
}

function etagOf(body: Buffer): string {
  return `"${createHash("md5").update(body).digest("hex")}"`;
}

export class FakeBackend implements StorageBackend {
  readonly bucket = "rendr-data-1-us-east-1";
  readonly region = "us-east-1";
  objects = new Map<string, StoredObject>();
  uploads = new Map<string, Upload>();
  #clock: FakeClock;

  constructor(clock: FakeClock) {
    this.#clock = clock;
  }

  #put(key: string, body: Buffer): string {
    const etag = etagOf(body);
    this.objects.set(key, { body, etag, modified: new Date(this.#clock.now()) });
    return etag;
  }

  async readVersioned(key: string) {
    const object = this.objects.get(key);
    return object && { text: object.body.toString("utf8"), version: object.etag, modified: object.modified };
  }

  async head(key: string) {
    const object = this.objects.get(key);
    return object && { size: object.body.length, version: object.etag };
  }

  async write(key: string, text: string): Promise<void> {
    this.#put(key, Buffer.from(text));
  }

  async writeIf(key: string, body: string | Buffer, version: string | undefined): Promise<boolean> {
    const object = this.objects.get(key);
    if (version === undefined ? object : object?.etag !== version) return false;
    this.#put(key, typeof body === "string" ? Buffer.from(body) : body);
    return true;
  }

  async list(prefix: string): Promise<StoredFile[]> {
    return [...this.objects].filter(([key]) => key.startsWith(prefix)).map(([key, object]) => ({ key, size: object.body.length, modified: object.modified }));
  }

  async remove(keys: string[]): Promise<void> {
    for (const key of keys) this.objects.delete(key);
  }

  async size(key: string): Promise<number | undefined> {
    return this.objects.get(key)?.body.length;
  }

  async unfinished(key: string): Promise<{ uploadId: string; parts: SentPart[] }[]> {
    return [...this.uploads]
      .filter(([, upload]) => upload.key === key)
      .sort(([, a], [, b]) => b.initiated - a.initiated)
      .map(([uploadId, upload]) => ({
        uploadId,
        parts: [...upload.parts].map(([number, part]) => ({ number, etag: part.etag, size: part.body.length, sha256: part.sha256 })),
      }));
  }

  async startUpload(key: string): Promise<string> {
    const id = `up-${randomUUID()}`;
    this.uploads.set(id, { key, initiated: this.#clock.now() + this.uploads.size, parts: new Map() });
    return id;
  }

  async completeUpload(key: string, uploadId: string, parts: { number: number; etag: string; sha256: string }[]): Promise<void> {
    const upload = this.uploads.get(uploadId);
    if (!upload || upload.key !== key) throw new Error("NoSuchUpload");
    const bodies = parts.map((part) => {
      const sent = upload.parts.get(part.number);
      if (!sent || sent.etag !== part.etag || sent.sha256 !== part.sha256) throw new Error(`InvalidPart ${part.number}`);
      return sent.body;
    });
    this.#put(key, Buffer.concat(bodies));
    this.uploads.delete(uploadId);
  }

  async presignPut(key: string, size: number): Promise<SignedRequest> {
    return { url: `${S3}/put?key=${encodeURIComponent(key)}&size=${size}`, headers: { "content-length": String(size) } };
  }

  async presignPart(key: string, uploadId: string, number: number, size: number, sha256: string): Promise<SignedRequest> {
    const query = new URLSearchParams({ key, uploadId, number: String(number), size: String(size), sha256 });
    return { url: `${S3}/part?${query}`, headers: { "content-length": String(size), "x-amz-checksum-sha256": sha256 } };
  }

  /** Good for two minutes, as the real one is; a range when `from` > 0, which the request must send as signed. */
  async presignGet(key: string, from: number): Promise<SignedRequest> {
    const query = new URLSearchParams({ key, expires: String(this.#clock.now() + 120_000), ...(from > 0 ? { range: `bytes=${from}-` } : {}) });
    return { url: `${S3}/get?${query}`, headers: from > 0 ? { range: `bytes=${from}-` } : {} };
  }

  /** S3, for the requests presigned above: refuses a body of another size, or a part whose checksum doesn't match. */
  readonly s3Fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const query = url.searchParams;
    const headers = new Headers(init.headers);
    const body = init.body ? Buffer.from(init.body as Uint8Array) : Buffer.alloc(0);
    init.signal?.throwIfAborted();
    if (url.pathname === "/put") {
      if (body.length !== Number(query.get("size"))) return new Response("size", { status: 403 });
      return new Response(null, { headers: { etag: this.#put(query.get("key")!, body) } });
    }
    if (url.pathname === "/part") {
      const sha256 = createHash("sha256").update(body).digest("base64");
      if (body.length !== Number(query.get("size")) || headers.get("x-amz-checksum-sha256") !== query.get("sha256") || sha256 !== query.get("sha256")) {
        return new Response("signature", { status: 403 });
      }
      const upload = this.uploads.get(query.get("uploadId")!);
      if (!upload) return new Response("upload", { status: 404 });
      const etag = etagOf(body);
      upload.parts.set(Number(query.get("number")), { body, etag, sha256 });
      return new Response(null, { headers: { etag } });
    }
    if (url.pathname === "/get") {
      if (this.#clock.now() > Number(query.get("expires"))) return new Response("expired", { status: 403 });
      // A signed header must be sent as signed; with none signed, any range may be asked for (it only fetches less).
      const signedRange = query.get("range");
      if (signedRange !== null && headers.get("range") !== signedRange) return new Response("signature", { status: 403 });
      const object = this.objects.get(query.get("key")!);
      if (!object) return new Response("missing", { status: 404 });
      const match = headers.get("if-match");
      if (match && match !== object.etag) return new Response(null, { status: 412 });
      const range = /^bytes=(\d+)-$/.exec(headers.get("range") ?? "");
      if (range) {
        const from = Number(range[1]);
        if (from >= object.body.length) return new Response(null, { status: 416 });
        return new Response(new Uint8Array(object.body.subarray(from)), { status: 206, headers: { etag: object.etag } });
      }
      return new Response(new Uint8Array(object.body), { headers: { etag: object.etag } });
    }
    return new Response("no such request", { status: 400 });
  };
}

export class FakeCloud implements ServerCloud {
  images = { list: async (): Promise<GpuImage[]> => this.imageList.map((image) => ({ ...image })) };
  imageList: GpuImage[] = [{ id: "ami-rendr", name: "rendr-gpu-blender-5.2.2-i-setup", state: "ready", version: IMAGE_VERSION }];
  /** Networks the server made sure have their S3 gateway endpoint, in order. */
  routesChecked: string[] = [];
  /** Throws from the next checks of the S3 gateway endpoint. */
  routeError: unknown;
  network = {
    placements: async (_type: string): Promise<Placement[]> => PLACEMENTS,
    findFirewall: async (_networkId: string): Promise<string | undefined> => "sg-rendr",
    storageRoute: async (networkId: string): Promise<string> => {
      if (this.routeError) throw this.routeError;
      this.routesChecked.push(networkId);
      return "vpce-1";
    },
  };
  setupMachines = { find: async () => undefined };
  alarm = new FakeAlarm();
  storage: FakeBackend;
  machines: CloudInstance[] = [];
  launches: LaunchSpec[] = [];
  /** Throws from the next launches, e.g. a CloudError "no-capacity". */
  launchError: unknown;
  credentialsMade: { uid: string; sessionName: string }[] = [];
  #clock: FakeClock;
  #byLaunch = new Map<string, string>();

  constructor(clock: FakeClock) {
    this.#clock = clock;
    this.storage = new FakeBackend(clock);
  }

  /** Machines EC2 doesn't list yet: its listing lags a launch by a few seconds. */
  unlisted = new Set<string>();

  async instances(): Promise<CloudInstance[]> {
    return this.machines.filter((machine) => !this.unlisted.has(machine.id)).map((machine) => ({ ...machine }));
  }

  /** Like RunInstances with a ClientToken: the same launch id again returns the machine it started. */
  async launch(spec: LaunchSpec): Promise<string> {
    if (this.launchError) throw this.launchError;
    const earlier = this.#byLaunch.get(spec.launchId);
    if (earlier) return earlier;
    const id = `i-${this.machines.length + 1}`;
    this.launches.push(spec);
    this.#byLaunch.set(spec.launchId, id);
    this.machines.push({
      id,
      type: spec.machineType,
      state: "pending",
      launchedAt: this.#clock.now(),
      userId: spec.owner,
      role: spec.kind === "job" ? "gpu-job" : "gpu",
      ...(spec.jobId ? { jobId: spec.jobId } : {}),
      launchId: spec.launchId,
    });
    return id;
  }

  async terminate(id: string): Promise<void> {
    const machine = this.machines.find((one) => one.id === id);
    if (machine && machine.state !== "terminated") Object.assign(machine, { state: "terminated", endedAt: this.#clock.now() });
  }

  async machineCredentials(uid: string, sessionName: string): Promise<TemporaryCredentials> {
    this.credentialsMade.push({ uid, sessionName });
    return { accessKeyId: "ASIA1", secretAccessKey: "secret", sessionToken: "session", expiration: this.#clock.now() + 3_600_000 };
  }
}
