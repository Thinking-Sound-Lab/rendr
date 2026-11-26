const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * An address rendr may talk to or open: https anywhere, plain http only on this computer (the site run with
 * `pnpm site`). Keys and installers never travel unencrypted across a network.
 */
export function isSafeWebAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}

/** Whether the address is this computer: fine for development, never for a release. */
export function isLoopbackAddress(value: string): boolean {
  try {
    return LOOPBACK.has(new URL(value).hostname);
  } catch {
    return false;
  }
}
