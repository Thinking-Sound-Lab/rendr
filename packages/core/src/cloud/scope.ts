import { CloudError } from "./errors.ts";

/*
 * Each customer's files live under their own folder in rendr's bucket: the customer's id goes right after the top
 * folder, so `projects/p-1/scene.blend` is `projects/<uid>/p-1/scene.blend` in storage. The top folders stay first so
 * the bucket's lifecycle rules (`jobs/` expire) still match by prefix. Clients and machine programs use the keys
 * without the id; rendr's server (packages/server) and the storage proxy on each machine (cloud/storage-proxy.py, which
 * repeats this rule) add it. A key outside these folders, or one that could climb out of its folder, is refused.
 */

export const SCOPED_TOPS = ["jobs", "projects"] as const;

const UID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function checkUid(uid: string): void {
  if (!UID.test(uid)) throw new Error(`Not a customer id: ${JSON.stringify(uid)}`);
}

/**
 * Throws unless `key` is a plain key under one of the scoped top folders. A trailing "/" is allowed, for prefixes, and
 * so is a top folder alone ("projects/"), which is the customer's whole folder.
 */
export function checkKey(key: string): void {
  const parts = key.split("/");
  const top = parts[0];
  const inner = parts.slice(1, key.endsWith("/") ? -1 : undefined);
  const plain = (inner.length > 0 || key === `${top}/`) && inner.every((part) => part !== "" && part !== "." && part !== "..");
  if (!(SCOPED_TOPS as readonly string[]).includes(top ?? "") || !plain || /[\u0000-\u001f\\]/.test(key)) {
    throw new CloudError("invalid", `rendr's storage has no file ${JSON.stringify(key)}.`);
  }
}

/** `jobs/x/y` for customer `uid` is `jobs/<uid>/x/y` in storage. */
export function scopeKey(uid: string, key: string): string {
  checkUid(uid);
  checkKey(key);
  const slash = key.indexOf("/");
  return `${key.slice(0, slash)}/${uid}${key.slice(slash)}`;
}

/** The customer's own key for a key in storage, or undefined if it isn't theirs. */
export function unscopeKey(uid: string, stored: string): string | undefined {
  checkUid(uid);
  for (const top of SCOPED_TOPS) {
    const prefix = `${top}/${uid}/`;
    if (stored.startsWith(prefix)) return `${top}/${stored.slice(prefix.length)}`;
  }
  return undefined;
}
