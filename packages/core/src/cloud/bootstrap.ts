import { gzipSync } from "node:zlib";

import { CLOUD_BLENDER } from "./catalog.ts";
import { cloudFile, startupScript, wholeNumber } from "./startup-script.ts";

/*
 * The contract between rendr and cloud/bootstrap.sh, the script a GPU machine runs on first boot: the
 * values rendr fills in, and the lines the script prints on the machine's serial console. Change both
 * sides together.
 */

/**
 * What an image made by this bootstrap.sh offers the machines that start from it. Machines rely on it, so the server
 * starts them only from an image at this version or newer, and setup won't call an older one "set up". Raise it when a
 * change to bootstrap.sh is something machines need. 1: before the storage proxy. 2: the storage proxy
 * (cloud/storage-proxy.py), which every machine's startup script uses for its files.
 */
export const IMAGE_VERSION = 2;

export interface BootstrapOptions {
  blenderVersion: string;
  idleStopMinutes: number;
  maxRunHours: number;
}

const PROGRESS = "rendr-setup: ";
const CHECK = "RENDR_CHECK ";
const OK = "RENDR_SETUP_OK";
const FAILED = "RENDR_SETUP_FAILED";

/** cloud/bootstrap.sh with rendr's settings filled in. */
export function bootstrapScript(options: BootstrapOptions): string {
  const release = Object.hasOwn(CLOUD_BLENDER, options.blenderVersion) ? CLOUD_BLENDER[options.blenderVersion] : undefined;
  if (!release) throw new Error(`rendr can't install Blender "${options.blenderVersion}" on GPU machines yet`);
  return startupScript("bootstrap.sh", {
    BLENDER_VERSION: options.blenderVersion,
    BLENDER_SHA256: release.linuxX64Sha256,
    IDLE_MINUTES: wholeNumber(options.idleStopMinutes, "idleStopMinutes"),
    MAX_HOURS: wholeNumber(options.maxRunHours, "maxRunHours"),
    // The script writes cloud/storage-proxy.py into the image. Compressed, it leaves room under EC2's 16 KB.
    STORAGE_PROXY: gzipSync(cloudFile("storage-proxy.py"), { level: 9 }).toString("base64"),
  });
}

export interface BootReport {
  /** The script finished, successfully or not. */
  done: boolean;
  ok: boolean;
  failure?: string;
  /** GPU checks by engine, e.g. { cycles: "ok", eevee: "failed" }. */
  checks: Record<string, string>;
  /** Progress messages, oldest first. */
  progress: string[];
}

/** What bootstrap.sh has reported so far. Console lines can carry prefixes, so markers are found anywhere in a line. */
export function parseBootLog(log: string): BootReport {
  const report: BootReport = { done: false, ok: false, checks: {}, progress: [] };
  for (const line of log.split(/\r?\n/)) {
    const check = line.indexOf(CHECK);
    const failed = line.indexOf(FAILED);
    const progress = line.indexOf(PROGRESS);
    if (check !== -1) {
      for (const pair of line.slice(check + CHECK.length).trim().split(/\s+/)) {
        const [engine, result] = pair.split("=");
        if (engine && result) report.checks[engine] = result;
      }
    } else if (failed !== -1) {
      report.done = true;
      report.ok = false;
      report.failure = line.slice(failed + FAILED.length).trim() || "unknown error";
    } else if (line.includes(OK)) {
      report.done = true;
      report.ok = true;
    } else if (progress !== -1) {
      const message = line.slice(progress + PROGRESS.length).trim();
      if (message && !report.progress.includes(message)) report.progress.push(message);
    }
  }
  return report;
}
