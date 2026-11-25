import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import type { S3Client } from "@aws-sdk/client-s3";
import type { STSClient } from "@aws-sdk/client-sts";

import { S3JobStorage } from "../../src/cloud/aws/s3-job-storage.ts";

const MIB = 1024 * 1024;
const sts = { send: async () => ({ Account: "1" }) } as unknown as STSClient;

interface Upload {
  key: string;
  initiated: Date;
  parts: Map<number, { body: Buffer; sha256: string }>;
}

/**
 * S3 as an upload sees it: objects, and unfinished multipart uploads whose parts are listed with the SHA-256 they were
 * sent with. While `hang` says so for a part, sending it hangs until the call is stopped, like a slow connection.
 */
function s3() {
  const objects = new Map<string, Buffer>();
  const uploads = new Map<string, Upload>();
  const calls: string[] = [];
  let hang = (_part: number) => false;
  let refuseListing = false;
  let next = 0;
  const client = {
    async send(command: { input: Record<string, any>; constructor: { name: string } }, options: { abortSignal?: AbortSignal } = {}) {
      const name = command.constructor.name.replace(/Command$/, "");
      const input = command.input;
      calls.push(name === "UploadPart" ? `UploadPart ${input.PartNumber}` : name);
      options.abortSignal?.throwIfAborted();
      switch (name) {
        case "PutObject":
          objects.set(input.Key, Buffer.from(input.Body));
          return { ETag: '"1"' };
        case "CreateMultipartUpload": {
          assert.equal(input.ChecksumAlgorithm, "SHA256");
          const id = `u${++next}`;
          uploads.set(id, { key: input.Key, initiated: new Date(Date.parse("2026-11-18T10:00:00Z") + next * 1000), parts: new Map() });
          return { UploadId: id };
        }
        case "UploadPart": {
          if (hang(input.PartNumber)) {
            await new Promise((_resolve, reject) => options.abortSignal?.addEventListener("abort", () => reject(options.abortSignal!.reason)));
          }
          const body = Buffer.from(input.Body);
          const sha256 = createHash("sha256").update(body).digest("base64");
          if (sha256 !== input.ChecksumSHA256) throw Object.assign(new Error("BadDigest"), { $metadata: { httpStatusCode: 400 } });
          uploads.get(input.UploadId)!.parts.set(input.PartNumber, { body, sha256 });
          return { ETag: `"p${input.PartNumber}"` };
        }
        case "ListMultipartUploads":
          if (refuseListing) throw Object.assign(new Error("AccessDenied"), { name: "AccessDenied", $metadata: { httpStatusCode: 403 } });
          return { Uploads: [...uploads].filter(([, upload]) => upload.key.startsWith(input.Prefix)).map(([UploadId, upload]) => ({ UploadId, Key: upload.key, Initiated: upload.initiated })) };
        case "ListParts": {
          const parts = [...uploads.get(input.UploadId)!.parts].sort(([a], [b]) => a - b);
          return { Parts: parts.map(([PartNumber, part]) => ({ PartNumber, ETag: `"p${PartNumber}"`, Size: part.body.length, ChecksumSHA256: part.sha256 })), IsTruncated: false };
        }
        case "CompleteMultipartUpload": {
          const upload = uploads.get(input.UploadId)!;
          const listed = input.MultipartUpload.Parts as Array<{ PartNumber: number; ETag: string; ChecksumSHA256: string }>;
          assert.deepEqual(listed.map((part) => part.PartNumber), [...upload.parts.keys()].sort((a, b) => a - b));
          for (const part of listed) assert.equal(part.ChecksumSHA256, upload.parts.get(part.PartNumber)!.sha256);
          objects.set(upload.key, Buffer.concat(listed.map((part) => upload.parts.get(part.PartNumber)!.body)));
          uploads.delete(input.UploadId);
          return {};
        }
        default:
          throw new Error(`unexpected ${name}`);
      }
    },
  };
  return {
    client: client as unknown as S3Client,
    objects,
    uploads,
    calls,
    hangWhile: (which: (part: number) => boolean) => (hang = which),
    refuseListing: () => (refuseListing = true),
  };
}

function file(data: Buffer): string {
  const path = join(mkdtempSync(join(tmpdir(), "rendr-upload-")), "square.blend");
  writeFileSync(path, data);
  return path;
}

test("a small file goes up in one request", async () => {
  const store = s3();
  const storage = new S3JobStorage(store.client, sts, { region: "us-east-1" });
  await storage.upload("projects/p-1/files/tex/wood.png", file(Buffer.from("PNG")));
  assert.equal(store.objects.get("projects/p-1/files/tex/wood.png")?.toString(), "PNG");
  assert.deepEqual(store.calls, ["PutObject"]);
});

test("a big upload stopped part way carries on from the parts S3 has, and a changed file starts again", async () => {
  const store = s3();
  const storage = new S3JobStorage(store.client, sts, { region: "us-east-1" });
  const data = randomBytes(40 * MIB); // Three parts: 16, 16 and 8 MiB.
  const path = file(data);
  const key = "projects/p-1/scene.blend";

  store.hangWhile((part) => part !== 1);
  const stop = new AbortController();
  const first = storage.upload(key, path, { signal: stop.signal, resume: true });
  while (![...store.uploads.values()].some((upload) => upload.parts.has(1))) await new Promise((resolve) => setTimeout(resolve, 10));
  stop.abort();
  await assert.rejects(first);
  assert.equal(store.objects.has(key), false, "a stopped upload isn't an object yet");

  store.hangWhile(() => false);
  store.calls.length = 0;
  await storage.upload(key, path, { resume: true });
  assert.ok(store.objects.get(key)!.equals(data));
  assert.deepEqual(store.calls.filter((call) => call.startsWith("UploadPart") || call === "CreateMultipartUpload").sort(), ["UploadPart 2", "UploadPart 3"], "only the parts S3 didn't have");

  // The same key, a different file: no part of an old upload is taken for it.
  store.hangWhile((part) => part !== 1);
  const again = new AbortController();
  const stopped = storage.upload(key, path, { signal: again.signal, resume: true });
  while (store.uploads.size === 0 || ![...store.uploads.values()].some((upload) => upload.parts.has(1))) await new Promise((resolve) => setTimeout(resolve, 10));
  again.abort();
  await assert.rejects(stopped);
  const changed = randomBytes(40 * MIB);
  writeFileSync(path, changed);
  store.hangWhile(() => false);
  store.calls.length = 0;
  await storage.upload(key, path, { resume: true });
  assert.ok(store.objects.get(key)!.equals(changed));
  assert.deepEqual(store.calls.filter((call) => call.startsWith("UploadPart") || call === "CreateMultipartUpload").sort(), ["CreateMultipartUpload", "UploadPart 1", "UploadPart 2", "UploadPart 3"]);
});

test("an upload that won't be resumed lists nothing first, and one whose listing S3 refuses starts again", async () => {
  const store = s3();
  const storage = new S3JobStorage(store.client, sts, { region: "us-east-1" });
  const data = randomBytes(20 * MIB);
  const path = file(data);

  // A render job's scene: its key is new, so there's nothing to look for (and no permission to list is needed).
  await storage.upload("jobs/j-1/scene/scene.blend", path);
  assert.deepEqual([...store.calls].sort(), ["CompleteMultipartUpload", "CreateMultipartUpload", "UploadPart 1", "UploadPart 2"]);

  store.refuseListing();
  store.calls.length = 0;
  await storage.upload("projects/p-1/files/sets/square.blend", path, { resume: true });
  assert.ok(store.objects.get("projects/p-1/files/sets/square.blend")!.equals(data));
  assert.equal(store.calls[0], "ListMultipartUploads");
  assert.ok(store.calls.includes("CreateMultipartUpload"));
});
