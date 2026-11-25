import { headers } from "next/headers";

/**
 * This site's address, for links that leave it (sign-in emails, the agent prompt, the rendr command's
 * approval link). RENDR_SITE_URL when set, which it should be in production; otherwise the request's host.
 */
export async function siteOrigin(): Promise<string> {
  if (process.env.RENDR_SITE_URL) return new URL(process.env.RENDR_SITE_URL).origin;
  const request = await headers();
  const host = request.get("x-forwarded-host") ?? request.get("host") ?? "localhost:3000";
  const protocol = request.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${protocol}://${host}`;
}
