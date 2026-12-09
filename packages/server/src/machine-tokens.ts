import { createHmac, timingSafeEqual } from "node:crypto";

/*
 * A machine's token, which its storage proxy shows the server for credentials: its launch id and an HMAC of it with the
 * server's secret. Made from the launch id rather than at random so a retried launch puts the same token in the same
 * startup script, which EC2 needs to treat the retry as the same request (its idempotency token is the launch id).
 * Nothing is stored: the server checks a token by making it again.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function mac(secret: string, launchId: string): string {
  return createHmac("sha256", secret).update(`rendr-machine:${launchId}`).digest("base64url");
}

export function machineToken(secret: string, launchId: string): string {
  if (!UUID.test(launchId)) throw new Error(`Not a launch id: ${launchId}`);
  return `${launchId.replaceAll("-", "")}${mac(secret, launchId)}`;
}

/** The launch id a token was made for, or undefined if it isn't one of this server's. */
export function launchOfToken(secret: string, token: string): string | undefined {
  if (!/^[0-9a-f]{32}[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
  const hex = token.slice(0, 32);
  const launchId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const expected = Buffer.from(mac(secret, launchId));
  const given = Buffer.from(token.slice(32));
  return given.length === expected.length && timingSafeEqual(given, expected) ? launchId : undefined;
}
