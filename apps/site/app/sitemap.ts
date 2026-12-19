import type { MetadataRoute } from "next";

import { allPosts } from "../lib/blog.ts";
import { PAGES } from "../lib/pages.ts";
import { siteOrigin } from "../lib/site.ts";

/** Every page search engines should know about. Posts say when they last changed, since their files do. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await siteOrigin();
  const posts = allPosts();
  return [
    { url: `${origin}/` },
    ...Object.values(PAGES).map(page => ({
      url: origin + page.path,
      ...(page === PAGES.blog && posts[0] && { lastModified: posts[0].date }),
    })),
    ...posts.map(post => ({ url: origin + post.path, lastModified: post.updated, images: [origin + post.cover] })),
    { url: `${origin}/llms.txt` },
    { url: `${origin}/terms` },
    { url: `${origin}/privacy` },
  ];
}
