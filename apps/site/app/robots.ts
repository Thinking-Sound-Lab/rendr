import type { MetadataRoute } from "next";

import { siteOrigin } from "../lib/site";

/** Search engines may read the home page; the signed-in pages and the API are for people and the rendr command. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/device", "/auth/", "/api/"] },
    sitemap: `${origin}/sitemap.xml`,
  };
}
