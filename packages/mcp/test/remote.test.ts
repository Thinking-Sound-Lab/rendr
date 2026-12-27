import assert from "node:assert/strict";
import { test } from "node:test";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { McpOAuth, mcpMetadata, mcpResource, newSecret, sha256, type McpGrant } from "@rendr/core/account";

test("the SDK discovers, registers and exchanges a browser grant for the Rendr resource", async () => {
  const issuer = "https://rendr.example";
  const serverUrl = new URL(issuer + "/mcp");
  const redirectUrl = "http://localhost:48921/callback";
  let grant: McpGrant | undefined;
  const oauth = new McpOAuth(issuer, newSecret(), {
    async authorizeMcp(row) { grant = row; },
    async exchangeMcp(p) {
      return !!grant && p.p_redirect === grant.redirect_uri && p.p_hash === grant.code_hash &&
        p.p_challenge === grant.challenge && p.p_client === grant.client_id && p.p_resource === grant.resource;
    },
  });
  const fetchFn: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.origin, issuer);
    switch (url.pathname) {
      case "/.well-known/oauth-protected-resource/mcp": return Response.json(mcpResource(issuer));
      case "/.well-known/oauth-authorization-server": return Response.json(mcpMetadata(issuer));
      case "/oauth/register": return oauth.register(await request.json());
      case "/oauth/token": return oauth.token(new URLSearchParams(await request.text()));
      default: throw new Error("Unexpected discovery URL " + url.pathname);
    }
  };
  let request!: URL;
  let verifier = "";
  let client: Awaited<ReturnType<OAuthClientProvider["clientInformation"]>>;
  let tokens: Awaited<ReturnType<OAuthClientProvider["tokens"]>>;
  const provider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: { client_name: "Test client", redirect_uris: [redirectUrl], token_endpoint_auth_method: "none" },
    clientInformation: () => client,
    saveClientInformation(value) { client = value; },
    tokens: () => tokens,
    saveTokens(value) { tokens = value; },
    redirectToAuthorization(url) { request = url; },
    codeVerifier: () => verifier,
    saveCodeVerifier(value) { verifier = value; },
    state: () => "test-state",
  };
  assert.equal(await auth(provider, { serverUrl, fetchFn }), "REDIRECT");
  assert.equal(request.pathname, "/oauth/authorize");
  const response = new URL(await oauth.decide(request.searchParams, "test-user", true));
  assert.equal(response.searchParams.get("state"), "test-state");
  const authorizationCode = response.searchParams.get("code")!;
  assert.equal(await auth(provider, { serverUrl, fetchFn, authorizationCode }), "AUTHORIZED");
  assert.match(tokens!.access_token, /^rma_/);
  assert.match(tokens!.refresh_token!, /^rmr_/);
});

test("each agent the website offers can register with the callbacks its docs give, and no other address can", async () => {
  const oauth = new McpOAuth("https://rendr.example", newSecret(), { async authorizeMcp() {}, async exchangeMcp() { return false; } });
  const agents = {
    Claude: ["https://claude.ai/api/mcp/auth_callback"],
    ChatGPT: ["https://chatgpt.com/connector_platform_oauth_redirect"],
    Codex: ["http://127.0.0.1:52014/callback"],
    // Cursor registers both at once, and one refused address refuses them all.
    Cursor: ["https://www.cursor.com/agents/mcp/oauth/callback", "http://localhost:8787/callback"],
  };
  for (const [client_name, redirect_uris] of Object.entries(agents)) {
    assert.equal(oauth.register({ client_name, redirect_uris }).status, 201, client_name);
  }
  for (const uri of [
    "https://www.cursor.com/agents/mcp/oauth/callback?next=https://evil.example", "https://cursor.com.evil.example/agents/mcp/oauth/callback",
    "http://www.cursor.com/agents/mcp/oauth/callback", "https://evil.example/callback",
  ]) {
    assert.equal(oauth.register({ client_name: "Cursor", redirect_uris: [uri, "http://localhost:8787/callback"] }).status, 400, uri);
  }
});
