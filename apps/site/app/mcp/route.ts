import { mcpChallenge } from "@rendr/core/account";
import { siteOrigin } from "../../lib/site.ts";

export const maxDuration = 120;

// Streamable HTTP in stateless mode. The GPU server validates each token
// against this site's resource. Never forward site cookies or follow redirects.
async function handle(request: Request) {
  const issuer = await siteOrigin();
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== issuer) return new Response(null, { status: 403 });
  const token = request.headers.get("authorization");
  if (!token?.match(/^Bearer rma_[\w-]{43}$/i)) return mcpChallenge(issuer);
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const upstream = new URL("/mcp", process.env.RENDR_GPU_URL ||
    (process.env.NODE_ENV === "production" ? "https://gpu.thinkingsoundlab.com" : "http://localhost:8080"));
  if (upstream.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(upstream.hostname)) throw new Error("Invalid GPU server URL");
  const headers = new Headers({ authorization: token });
  for (const name of ["content-type", "accept", "mcp-protocol-version"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const body = await request.arrayBuffer();
  if (body.byteLength > 4 * 1024 * 1024) return new Response(null, { status: 413 });
  const response = await fetch(upstream, { method: "POST", headers, body, redirect: "error", cache: "no-store", signal: request.signal });
  if (response.status === 401) return mcpChallenge(issuer);
  return new Response(response.body, { status: response.status, headers: {
    "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store",
  } });
}

export { handle as POST, handle as GET, handle as DELETE };
