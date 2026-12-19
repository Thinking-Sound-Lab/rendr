import { agentGuide } from "../../lib/agent-guide.ts";
import { allPosts } from "../../lib/blog.ts";
import { siteOrigin } from "../../lib/site.ts";

/** Built with the site: it lists the blog's posts, files that are only read while it builds. */
export const dynamic = "force-static";

export async function GET(): Promise<Response> {
  const origin = await siteOrigin();
  return new Response(agentGuide(origin, allPosts()), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
      link: `<${origin}/llms.txt>; rel="canonical"`,
    },
  });
}
