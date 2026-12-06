import { installScript } from "../../lib/install-script";

export const dynamic = "force-dynamic";

/** `curl -fsSL <site>/install | sh`, as the dashboard's prompt tells the agent. */
export function GET() {
  return new Response(installScript(process.env.RENDR_DOWNLOAD_URL), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
