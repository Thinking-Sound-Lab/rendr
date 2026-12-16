import { agentGuide } from "../../lib/agent-guide.ts";
import { siteOrigin } from "../../lib/site.ts";

export async function GET(): Promise<Response> {
  const origin = await siteOrigin();
  return new Response(agentGuide(origin, process.env.RENDR_SUBSCRIPTIONS === "on"), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
      link: `<${origin}/llms.txt>; rel="canonical"`,
    },
  });
}
