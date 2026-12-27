import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { newSecret, sha256 } from "./api-keys.ts";

export interface McpGrant {
  user_id: string;
  code_hash: string;
  client_name: string;
  client_id: string;
  redirect_uri: string;
  challenge: string;
  resource: string;
}

export interface McpExchange {
  p_client: string;
  p_resource: string;
  p_hash: string;
  p_redirect: string | null;
  p_challenge: string | null;
  p_access: string;
  p_refresh: string;
}

export interface McpAuthorizationStore {
  authorizeMcp(grant: McpGrant): Promise<void>;
  exchangeMcp(params: McpExchange): Promise<boolean>;
}

export function mcpMetadata(issuer: string) {
  return {
    issuer, authorization_endpoint: issuer + "/oauth/authorize", token_endpoint: issuer + "/oauth/token",
    registration_endpoint: issuer + "/oauth/register", response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"], token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"], scopes_supported: ["rendr"],
    authorization_response_iss_parameter_supported: true,
  };
}

export function mcpResource(issuer: string) {
  return { resource: issuer + "/mcp", authorization_servers: [issuer], scopes_supported: ["rendr"], bearer_methods_supported: ["header"] };
}

export function mcpChallenge(issuer: string) {
  return new Response(null, { status: 401, headers: {
    "WWW-Authenticate": `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/mcp", scope="rendr"`,
    "Cache-Control": "no-store",
  } });
}

const loopback = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?(\/callback(?:\/[a-zA-Z0-9_-]{1,128})?)$/;
/** The web pages that finish a sign-in, exactly as each agent's docs give them. Cursor (now Grok Build) registers its page
 * beside a loopback address, and its desktop app may use either, so without it Cursor can't register at all. */
const hosted = new Set([
  "https://chatgpt.com/connector_platform_oauth_redirect",
  "https://claude.ai/api/mcp/auth_callback",
  "https://www.cursor.com/agents/mcp/oauth/callback",
]);
function callback(uri: string): string | undefined {
  const match = loopback.exec(uri);
  if (match && URL.canParse(uri)) return match[1]! + match[2]!;
  if (hosted.has(uri)) return uri;
}

function validScope(value: string | null) {
  return !value || value.split(" ").every(s => s === "rendr" || s === "offline_access");
}

function unique(params: URLSearchParams) {
  return new Set(params.keys()).size === params.size;
}

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
}

interface Client { name: string; callbacks: string[] }

/** Public clients use PKCE. Sign the registration instead of storing unauthenticated
 * requests. Never fetch client metadata or send browser redirects to arbitrary hosts. */
export class McpOAuth {
  readonly issuer: string;
  readonly #secret: Buffer;
  readonly #store: McpAuthorizationStore;

  constructor(issuer: string, secret: string, store: McpAuthorizationStore) {
    this.issuer = issuer;
    this.#secret = createHmac("sha256", secret).update("rendr:mcp:dcr:v1:" + issuer).digest();
    this.#store = store;
  }

  #sign(value: string) {
    return createHmac("sha256", this.#secret).update(value).digest("base64url");
  }

  #client(id: string): Client | undefined {
    const [value, sig] = id.split(".");
    if (!value || !sig || id.length > 2400 || id !== value + "." + sig || !/^[\w-]{43}$/.test(sig)) return;
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(this.#sign(value)))) return;
    return JSON.parse(Buffer.from(value, "base64url").toString()) as Client;
  }

  register(data: Record<string, unknown>) {
    const uris = data.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || uris.length > 6 ||
        !uris.every(uri => typeof uri === "string" && callback(uri))) return reply({ error: "invalid_redirect_uri" }, 400);
    const name = typeof data.client_name === "string" ? data.client_name.replace(/[^a-zA-Z0-9 ._-]/g, "").trim().slice(0, 60) : "";
    const client = { name: name || "MCP client", callbacks: uris.map(callback), nonce: newSecret() };
    const encoded = Buffer.from(JSON.stringify(client)).toString("base64url");
    return reply({ client_id: encoded + "." + this.#sign(encoded), client_name: client.name, redirect_uris: uris,
      token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }, 201);
  }

  /** Vary only the loopback port between registration and browser login. Bind
   * the exact redirect (including port) to the code for the token exchange. */
  inspect(query: URLSearchParams) {
    const client_id = query.get("client_id") ?? "";
    const client = this.#client(client_id);
    const redirect_uri = query.get("redirect_uri") ?? "";
    const target = callback(redirect_uri);
    const challenge = query.get("code_challenge") ?? "";
    const resource = this.issuer + "/mcp";
    if (!unique(query) || !client || !target || !client.callbacks.includes(target) ||
        query.get("response_type") !== "code" || query.get("code_challenge_method") !== "S256" ||
        !/^[\w-]{43}$/.test(challenge) || !validScope(query.get("scope")) ||
        (query.has("resource") && query.get("resource") !== resource) || (query.get("state")?.length ?? 0) > 2048) return;
    return { client_id, client_name: client.name, redirect_uri, challenge, resource };
  }

  async decide(query: URLSearchParams, userId: string, approved: boolean) {
    const details = this.inspect(query);
    if (!details) throw new Error("Invalid authorization request.");
    const target = new URL(details.redirect_uri);
    if (query.has("state")) target.searchParams.set("state", query.get("state")!);
    target.searchParams.set("iss", this.issuer);
    if (approved) {
      const code = newSecret();
      await this.#store.authorizeMcp({ ...details, user_id: userId, code_hash: sha256(code) });
      target.searchParams.set("code", code);
    } else target.searchParams.set("error", "access_denied");
    return target.toString();
  }

  async token(form: URLSearchParams) {
    const client = form.get("client_id") ?? "";
    if (!unique(form) || !this.#client(client)) return reply({ error: "invalid_client" }, 400);
    const resource = this.issuer + "/mcp";
    if (form.has("resource") && form.get("resource") !== resource) return reply({ error: "invalid_target" }, 400);
    if (!validScope(form.get("scope"))) return reply({ error: "invalid_scope" }, 400);
    const type = form.get("grant_type");
    if (type !== "authorization_code" && type !== "refresh_token") return reply({ error: "unsupported_grant_type" }, 400);
    const refresh = type === "refresh_token";
    const verifier = form.get("code_verifier") ?? "";
    const token = form.get(refresh ? "refresh_token" : "code") ?? "";
    const redirect = form.get("redirect_uri") ?? "";
    if (refresh ? !/^rmr_[\w-]{43}$/.test(token) :
        !/^[\w-]{43}$/.test(token) || !/^[\w.~-]{43,128}$/.test(verifier) || !callback(redirect)) {
      return reply({ error: "invalid_grant" }, 400);
    }
    const access = "rma_" + newSecret();
    const next = "rmr_" + newSecret();
    const ok = await this.#store.exchangeMcp({
      p_client: client, p_resource: resource, p_hash: sha256(token), p_redirect: refresh ? null : redirect,
      p_challenge: refresh ? null : createHash("sha256").update(verifier).digest("base64url"),
      p_access: sha256(access), p_refresh: sha256(next),
    });
    if (!ok) return reply({ error: "invalid_grant" }, 400);
    return reply({ access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: next, scope: "rendr" });
  }
}
