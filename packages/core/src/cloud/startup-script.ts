import { readFileSync } from "node:fs";
import { join } from "node:path";

import { coreDir } from "../paths.ts";

/** A file from core's cloud/ folder, as it is: the programs machines run, like render-blender.py. */
export function cloudFile(name: string): string {
  return readFileSync(join(coreDir(), "cloud", name), "utf8");
}

/** EC2 rejects user data over 16 KB. */
const MAX_SCRIPT_BYTES = 16 * 1024;

/**
 * A script from core's cloud/ folder with its {{KEY}} placeholders filled in, for a machine to run when it
 * boots. Callers check their values: they go into the script as they are.
 */
export function startupScript(name: string, values: Record<string, string>): string {
  const template = cloudFile(name);
  const script = template.replace(/\{\{(\w+)\}\}/g, (_placeholder, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`${name} uses an unknown value {{${key}}}`);
    return value;
  });
  if (Buffer.byteLength(script) > MAX_SCRIPT_BYTES) throw new Error(`${name} is over EC2's 16 KB limit for user data`);
  return script;
}

/** A value for a startup script that must be a whole number of at least `min`. */
export function wholeNumber(value: number, name: string, min = 1): string {
  if (!Number.isInteger(value) || value < min) throw new Error(`${name} must be a whole number of at least ${min}, not ${value}`);
  return String(value);
}

/**
 * A storage address safe to put in a startup script: https with plain path segments, or, on rendr's GPU server, the
 * machine's own storage proxy (storage-proxy.ts), exactly. Nothing else, so nothing in it can break out of its quotes.
 */
export function isSafeStorageUrl(url: string): boolean {
  return /^(https:\/\/[A-Za-z0-9.-]+(:\d+)?|http:\/\/127\.0\.0\.1:8091)(\/[A-Za-z0-9._-]+)+$/.test(url);
}
