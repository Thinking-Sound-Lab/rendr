import { existsSync, mkdirSync, statSync, utimesSync } from "node:fs";
import { dirname } from "node:path";

import { systemClock, type Clock } from "./clock.ts";
import type { JobStorage, StoredFile } from "./machine.ts";

/* Bringing what machines wrote (frames, videos, previews) down to this computer, for render jobs and projects. */

/** Downloads at once: frames are small and many. */
const CONCURRENCY = 8;

/**
 * Whether `target` already holds `file`: the same size, and not older than storage's copy. A download is stamped
 * with storage's time, so a later file of the same size (a frame rendered again) isn't taken for it.
 */
export function alreadyDownloaded(file: StoredFile, target: string): boolean {
  if (!existsSync(target)) return false;
  const local = statSync(target);
  return local.size === file.size && (!file.modified || local.mtimeMs >= file.modified.getTime());
}

export interface DownloadOptions {
  clock?: Clock;
  /**
   * When to stop (clock time). No download starts after it, and one still going is stopped there, keeping what it has
   * so the next call carries on: a call ends in time however many and however big the files are.
   */
  deadline?: number;
  /** The error to throw when a download fails, given the file and where it was going. */
  failure?: (file: StoredFile, target: string, error: unknown) => Error;
}

/**
 * Downloads each file to `targetOf(file)`, a few at a time, skipping those already there. Returns how many are in
 * place, and whether that's all of them.
 */
export async function downloadFiles(
  storage: Pick<JobStorage, "download">,
  files: StoredFile[],
  targetOf: (file: StoredFile) => string,
  options: DownloadOptions = {},
): Promise<{ inPlace: number; complete: boolean }> {
  const clock = options.clock ?? systemClock;
  const queue = files.map((file) => ({ file, target: targetOf(file) })).filter((item) => !alreadyDownloaded(item.file, item.target));
  let inPlace = files.length - queue.length;
  const stop = new AbortController();
  const timer = options.deadline === undefined ? undefined : setTimeout(() => stop.abort(), Math.max(0, options.deadline - clock.now()));
  const late = () => stop.signal.aborted || (options.deadline !== undefined && clock.now() >= options.deadline);
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      if (late()) return;
      try {
        mkdirSync(dirname(item.target), { recursive: true });
        await storage.download(item.file.key, item.target, { signal: stop.signal });
        if (item.file.modified) utimesSync(item.target, item.file.modified, item.file.modified);
      } catch (error) {
        if (stop.signal.aborted) return; // Stopped at the deadline; its .part is where the next call starts.
        stop.abort();
        throw options.failure ? options.failure(item.file, item.target, error) : error;
      }
      inPlace++;
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  } finally {
    clearTimeout(timer);
  }
  return { inPlace, complete: inPlace === files.length };
}
