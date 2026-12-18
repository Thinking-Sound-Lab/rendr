import { headers } from "next/headers";

/**
 * This site's address, for links that leave it (the Google sign-in callback, the agent prompt, the rendr command's approval
 * link). Only ever from settings rendr or Vercel set, never from the request in production, where its Host
 * header could be anyone's: RENDR_SITE_URL, else Vercel's own address for the deployment. In development, the
 * request's host.
 */
export async function siteOrigin(): Promise<string> {
  if (process.env.RENDR_SITE_URL) return new URL(process.env.RENDR_SITE_URL).origin;
  const vercel = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  if (process.env.NODE_ENV === "production") throw new Error("Set RENDR_SITE_URL to this site's address, like https://rendr.example.");
  const request = await headers();
  const host = request.get("host") ?? "localhost:3000";
  return `http://${host}`;
}

/**
 * The internet address of whoever made this request, as Vercel saw it (it sets these headers itself). Undefined
 * anywhere else, where a client could write them.
 */
export async function clientAddress(): Promise<string | undefined> {
  if (!process.env.VERCEL) return undefined;
  const request = await headers();
  const address = request.get("x-real-ip") ?? request.get("x-forwarded-for")?.split(",")[0];
  return address?.trim() || undefined;
}

/**
 * The two-letter country Vercel placed this request in (it sets the header itself). Undefined anywhere else, where a
 * client could write it.
 */
export async function visitorCountry(): Promise<string | undefined> {
  if (!process.env.VERCEL) return undefined;
  return (await headers()).get("x-vercel-ip-country")?.toUpperCase() || undefined;
}
