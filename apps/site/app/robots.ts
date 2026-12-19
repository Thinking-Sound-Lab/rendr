import type { MetadataRoute } from "next";

import { siteOrigin } from "../lib/site.ts";

/** Search engines may read the public pages; the signed-in pages and the API are for people and the rendr command. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/welcome", "/device", "/auth/", "/oauth/", "/api/", "/ingest/"] },
    sitemap: `${origin}/sitemap.xml`,
  };
}
