import { readFileSync } from "node:fs";
import { join } from "node:path";

import { coreDir } from "../paths.ts";

/*
 * The contract between rendr and cloud/bootstrap.sh, the script a GPU machine runs on first boot: the
 * values rendr fills in, and the lines the script prints on the machine's serial console. Change both
 * sides together.
 */

export interface BootstrapOptions {
  blenderVersion: string;
  idleStopMinutes: number;
  maxRunHours: number;
}

/** EC2 rejects user data over 16 KB. */
const MAX_SCRIPT_BYTES = 16 * 1024;

const PROGRESS = "rendr-setup: ";
const CHECK = "RENDR_CHECK ";
const OK = "RENDR_SETUP_OK";
const FAILED = "RENDR_SETUP_FAILED";

/** cloud/bootstrap.sh with rendr's settings filled in. */
export function bootstrapScript(options: BootstrapOptions): string {
  if (!/^\d+\.\d+\.\d+$/.test(options.blenderVersion)) throw new Error(`Invalid Blender version "${options.blenderVersion}"`);
  const values: Record<string, string> = {
    BLENDER_VERSION: options.blenderVersion,
    IDLE_MINUTES: wholeNumber(options.idleStopMinutes, "idleStopMinutes"),
    MAX_HOURS: wholeNumber(options.maxRunHours, "maxRunHours"),
  };

  const template = readFileSync(join(coreDir(), "cloud", "bootstrap.sh"), "utf8");
  const script = template.replace(/\{\{(\w+)\}\}/g, (_placeholder, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`bootstrap.sh uses an unknown value {{${key}}}`);
    return value;
  });
  if (Buffer.byteLength(script) > MAX_SCRIPT_BYTES) throw new Error("bootstrap.sh is over EC2's 16 KB limit for user data");
  return script;
}

function wholeNumber(value: number, name: string): string {
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a whole number above 0, not ${value}`);
  return String(value);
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
