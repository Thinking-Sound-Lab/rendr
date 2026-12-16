import { McpOAuth } from "@rendr/core/account";
import { accountStore } from "./accounts.ts";
import { siteOrigin } from "./site.ts";
import { supabaseSecretKey } from "./supabase/env.ts";

export async function authorization() {
  return new McpOAuth(await siteOrigin(), supabaseSecretKey(), accountStore());
}

export async function oauthPost(request: Request, kind: "register" | "token") {
  const invalid = () => Response.json({ error: "invalid_request" }, { status: 400 });
  const raw = await request.text();
  if (raw.length > 16384) return invalid();
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const auth = await authorization();
  if (kind === "token") {
    if (type !== "application/x-www-form-urlencoded") return invalid();
    return auth.token(new URLSearchParams(raw));
  }
  if (type !== "application/json") return invalid();
  try {
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? auth.register(data) : invalid();
  } catch {
    return invalid();
  }
}
