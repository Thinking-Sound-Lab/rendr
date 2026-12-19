import { allPosts, AUTHOR } from "../../lib/blog.ts";
import { PAGES } from "../../lib/pages.ts";
import { siteOrigin } from "../../lib/site.ts";

/** Built with the site: the posts are files, which are only read while it builds. */
export const dynamic = "force-static";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The blog as an Atom feed, for feed readers and the search engines that follow them. */
export async function GET(): Promise<Response> {
  const origin = await siteOrigin();
  const posts = allPosts();
  const at = (day: string) => `${day}T00:00:00Z`;
  const updated = posts.map(post => post.updated).sort().at(-1) ?? "2026-12-19";
  const feed = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Rendr blog</title>
  <subtitle>${escape(PAGES.blog.description)}</subtitle>
  <id>${origin}/blog</id>
  <link href="${origin}/blog"/>
  <link rel="self" type="application/atom+xml" href="${origin}/feed.xml"/>
  <updated>${at(updated)}</updated>
  <author><name>${AUTHOR}</name></author>
${posts.map(post => `  <entry>
    <title>${escape(post.title)}</title>
    <id>${origin}${post.path}</id>
    <link href="${origin}${post.path}"/>
    <published>${at(post.date)}</published>
    <updated>${at(post.updated)}</updated>
    <category term="${escape(post.tag)}"/>
    <summary>${escape(post.description)}</summary>
  </entry>`).join("\n")}
</feed>
`;
  return new Response(feed, { headers: { "content-type": "application/atom+xml; charset=utf-8" } });
}
