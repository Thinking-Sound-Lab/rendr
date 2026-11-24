import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";

import type { S3Client } from "@aws-sdk/client-s3";
import type { STSClient } from "@aws-sdk/client-sts";

import { downloadFiles } from "@rendr/core";

import { S3JobStorage } from "../../src/cloud/aws/s3-job-storage.ts";

import { FakeClock } from "./fakes.ts";

test("a download still going at the deadline is stopped, and the call says what's left", async () => {
  const clock = new FakeClock();
  const storage = {
    // A big file: it never finishes on its own.
    download: (_key: string, _file: string, options: { signal?: AbortSignal } = {}) =>
      new Promise<void>((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(options.signal!.reason))),
  };
  const dir = mkdtempSync(join(tmpdir(), "rendr-downloads-"));
  const started = Date.now();
  const result = await downloadFiles(storage, [{ key: "video/shot.mp4", size: 5e9 }], (file) => join(dir, file.key), { clock, deadline: clock.now() + 50 });
  assert.deepEqual(result, { inPlace: 0, complete: false });
  assert.ok(Date.now() - started < 5_000, "it returned at the deadline");
});

/** An S3 client that serves one object, and on the first request stops after its first half. */
function s3Serving(data: Buffer, etag: string) {
  const requests: Array<Record<string, unknown>> = [];
  const client = {
    async send(command: { input: Record<string, unknown>; constructor: { name: string } }, options: { abortSignal?: AbortSignal } = {}) {
      requests.push(command.input);
      const range = command.input.Range as string | undefined;
      if (range && command.input.IfMatch !== etag) throw Object.assign(new Error("PreconditionFailed"), { $metadata: { httpStatusCode: 412 } });
      const from = range ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
      const half = data.length / 2;
      async function* body() {
        if (from === 0) {
          yield data.subarray(0, half);
          // The connection hangs until the call is stopped.
          await new Promise((_resolve, reject) => options.abortSignal?.addEventListener("abort", () => reject(new Error("aborted"))));
        }
        yield data.subarray(from);
      }
      return { ETag: etag, Body: Readable.from(body()) };
    },
  };
  return { client: client as unknown as S3Client, requests };
}

const sts = { send: async () => ({ Account: "1" }) } as unknown as STSClient;

test("an S3 download stopped part way carries on from where it stopped, on the same version of the file", async () => {
  const data = Buffer.from("0123456789abcdef");
  const { client, requests } = s3Serving(data, '"v1"');
  const storage = new S3JobStorage(client, sts, { region: "us-east-1" });
  const file = join(mkdtempSync(join(tmpdir(), "rendr-s3-")), "shot.mp4");

  const stop = new AbortController();
  const first = storage.download("video/shot.mp4", file, { signal: stop.signal });
  await new Promise((resolve) => setTimeout(resolve, 50));
  stop.abort();
  await assert.rejects(first);
  assert.equal(existsSync(file), false, "a part never looks finished");
  assert.equal(readFileSync(`${file}.part`, "utf8"), "01234567");

  await storage.download("video/shot.mp4", file);
  assert.equal(readFileSync(file, "utf8"), "0123456789abcdef");
  assert.deepEqual([requests[1]!.Range, requests[1]!.IfMatch], ["bytes=8-", '"v1"']);
  assert.equal(existsSync(`${file}.part.etag`), false);
});
