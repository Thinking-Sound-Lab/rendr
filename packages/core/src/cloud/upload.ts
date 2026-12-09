import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";

import { CloudError } from "./errors.ts";

/*
 * Uploading a file in parts, whatever carries the parts: S3 itself (aws/s3-job-storage.ts), or presigned S3 addresses
 * rendr's server hands out (rendr/storage.ts). A small file goes up in one request. A big one goes up in parts, a few
 * at a time, each with the SHA-256 of what was read for it. With `resume`, a stopped upload's parts stay in storage,
 * and the next upload of the file to the key lists them and sends only those it doesn't find there with the same size
 * and SHA-256: a file that changed since starts again, and so does one whose listing is refused.
 */

/** A file bigger than this goes up in parts of this size (or more, for S3's 10,000 parts), a few at a time. */
export const PART_BYTES = 16 * 1024 * 1024;
const MAX_PARTS = 10_000;
const PARTS_AT_ONCE = 4;

/** A part of an unfinished upload, as storage lists it. */
export interface SentPart {
  number: number;
  etag: string;
  size: number;
  /** Base64, as S3 gives it. */
  sha256: string;
}

/** An unfinished upload of the key; its parts are listed only when asked for. */
export interface UnfinishedUpload {
  uploadId: string;
  parts(signal?: AbortSignal): Promise<SentPart[]>;
}

/** One upload of one file to one key, as the storage behind it does it. */
export interface UploadTransport {
  /** Sends the whole of a small file in one request. */
  putWhole(body: Buffer, signal?: AbortSignal): Promise<void>;
  /** Unfinished uploads of the key, newest first. */
  unfinished(signal?: AbortSignal): Promise<UnfinishedUpload[]>;
  /** Starts an upload in parts; returns its id. */
  start(signal?: AbortSignal): Promise<string>;
  /** Sends one part with its SHA-256; returns its ETag. */
  putPart(uploadId: string, number: number, body: Buffer, sha256: string, signal?: AbortSignal): Promise<string>;
  /** Finishes the upload from its parts, in order. */
  complete(uploadId: string, parts: { number: number; etag: string; sha256: string }[]): Promise<void>;
}

/** How a file of `size` bytes is split: the part size, how many parts, and each one's size. */
export function partPlan(size: number): { partBytes: number; count: number; sizeOf: (part: number) => number } {
  const partBytes = Math.max(PART_BYTES, Math.ceil(size / MAX_PARTS));
  return { partBytes, count: Math.max(1, Math.ceil(size / partBytes)), sizeOf: (part) => Math.min(partBytes, size - (part - 1) * partBytes) };
}

/** Base64, as S3 takes it. */
export function sha256Base64(data: Buffer): string {
  return createHash("sha256").update(data).digest("base64");
}

/** Uploads `file` through `transport` (see the top of this file). `transportFor` gets the file's size first. */
export async function uploadInParts(
  file: string,
  transportFor: (size: number) => UploadTransport,
  options: { signal?: AbortSignal; resume?: boolean } = {},
): Promise<void> {
  const { signal } = options;
  const size = statSync(file).size;
  const transport = transportFor(size);
  const { partBytes, count, sizeOf } = partPlan(size);
  const handle = await open(file, "r");
  try {
    const read = (part: number) => readPart(handle, file, (part - 1) * partBytes, sizeOf(part));
    if (size <= partBytes) {
      await transport.putWhole(await read(1), signal);
      return;
    }

    let resumed: { uploadId: string; parts: SentPart[] } | undefined;
    if (options.resume) {
      // A part storage has counts only if it's what this file has there now.
      const fits = async (part: SentPart) => part.number <= count && part.size === sizeOf(part.number) && part.sha256 === sha256Base64(await read(part.number));
      try {
        resumed = await resumable(transport, fits, signal);
      } catch (error) {
        signal?.throwIfAborted();
        void error; // Listing isn't needed to upload: start again.
      }
    }
    const sent = new Map<number, { etag: string; sha256: string }>(resumed?.parts.map((part) => [part.number, { etag: part.etag, sha256: part.sha256 }]));
    const uploadId = resumed?.uploadId ?? (await transport.start(signal));

    const queue = Array.from({ length: count }, (_, index) => index + 1).filter((part) => !sent.has(part));
    let failed = false;
    const worker = async () => {
      for (let part = queue.shift(); part !== undefined && !failed; part = queue.shift()) {
        try {
          signal?.throwIfAborted();
          const body = await read(part);
          const sum = sha256Base64(body);
          sent.set(part, { etag: await transport.putPart(uploadId, part, body, sum, signal), sha256: sum });
        } catch (error) {
          failed = true; // The other workers stop taking parts: what's sent is kept for the next upload.
          throw error;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARTS_AT_ONCE, queue.length) }, worker));

    // Not stopped by the signal: finishing takes a moment, and an upload stopped here would start again next time.
    await transport.complete(
      uploadId,
      [...sent].sort(([a], [b]) => a - b).map(([number, part]) => ({ number, etag: part.etag, sha256: part.sha256 })),
    );
  } finally {
    await handle.close();
  }
}

/**
 * The newest unfinished upload whose parts all pass `fits`, with its parts. Others are left for storage to delete
 * (its lifecycle rules): one may be another upload's that's still going.
 */
async function resumable(
  transport: UploadTransport,
  fits: (part: SentPart) => Promise<boolean>,
  signal: AbortSignal | undefined,
): Promise<{ uploadId: string; parts: SentPart[] } | undefined> {
  for (const upload of await transport.unfinished(signal)) {
    const parts = await upload.parts(signal);
    let all = true;
    for (const part of parts) {
      signal?.throwIfAborted();
      if (!(await fits(part))) {
        all = false;
        break;
      }
    }
    if (all) return { uploadId: upload.uploadId, parts };
  }
  return undefined;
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
