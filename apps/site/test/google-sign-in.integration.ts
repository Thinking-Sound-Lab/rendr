import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { test, type TestContext } from "node:test";
import next from "next";

import { SKILL_DOWNLOAD, SKILL_THANKS } from "../lib/skill-links.ts";

async function listen(t: TestContext, server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server[Symbol.asyncDispose]());
  const address = server.address();
  assert(address && typeof address === "object");
  return new URL(`http://127.0.0.1:${address.port}`);
}

function location(response: Response) {
  const url = response.headers.get("location");
  assert(url, `Expected redirect, got HTTP ${response.status}`);
  return new URL(url, response.url);
}

// Run after next build. Only the Supabase token endpoint is simulated. The form, server
// action, PKCE verifier cookie, callback and session cookies all go through Next.
test("Google sign-in preserves return paths through the form, callback and retry", async (t) => {
  const exchanges: string[] = [];
  let challenge: string;
  const auth = await listen(t, createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { auth_code, code_verifier } = JSON.parse(body);
    exchanges.push(auth_code);
    const valid = req.method === "POST" && req.url === "/auth/v1/token?grant_type=pkce" &&
      typeof code_verifier === "string" && createHash("sha256").update(code_verifier).digest("base64url") === challenge &&
      auth_code === "valid";
    res.writeHead(valid ? 200 : 400, { "content-type": "application/json" });
    res.end(JSON.stringify(valid
      ? { access_token: "test-access", refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, user: { id: "test-user" } }
      : { error: "invalid_grant", message: "Expired code" }));
  }));

  const server = createServer();
  const site = await listen(t, server);
  site.hostname = "localhost"; // Next normalizes loopback addresses in redirects.
  process.env.RENDR_SITE_URL = site.origin;
  process.env.NEXT_PUBLIC_SUPABASE_URL = auth.origin;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  const app = next({ dev: false, hostname: site.hostname, port: Number(site.port) });
  t.after(() => app.close());
  await app.prepare();
  server.on("request", app.getRequestHandler());

  async function start(login: URL, destination: string) {
    const html = await (await fetch(login, { redirect: "error" })).text();
    assert.match(html, /Continue with Google/);
    assert.doesNotMatch(html, /name="email"/);
    if (login.searchParams.has("error")) assert.match(html, /Google sign-in failed/);
    const action = html.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    const nextPath = html.match(/name="next" value="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
    assert(action);
    assert.equal(nextPath, destination);
    const form = new FormData();
    form.set(action, "");
    form.set("next", nextPath);
    const response = await fetch(login, { method: "POST", body: form, headers: { origin: site.origin }, redirect: "manual" });
    const authorize = location(response);
    assert.equal(authorize.origin, auth.origin);
    assert.equal(authorize.pathname, "/auth/v1/authorize");
    assert.equal(authorize.searchParams.get("provider"), "google");
    const callback = new URL(authorize.searchParams.get("redirect_to")!);
    assert.equal(callback.origin, site.origin);
    assert.equal(callback.pathname, "/auth/callback");
    assert.equal(callback.searchParams.get("next"), destination);
    challenge = authorize.searchParams.get("code_challenge")!;
    const cookie = response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    assert.match(cookie, /code-verifier=/);
    return (params: Record<string, string>) => {
      for (const [key, value] of Object.entries(params)) callback.searchParams.set(key, value);
      return fetch(callback, { headers: { cookie }, redirect: "manual" });
    };
  }

  await t.test("missing codes and legacy email links cannot start a session", async () => {
    for (const query of ["", "token_hash=unused&type=email"]) {
      const response = await fetch(new URL(`/auth/callback?${query}`, site), { redirect: "manual" });
      assert.equal(location(response).pathname, "/login");
      assert.equal(location(response).searchParams.get("error"), "google");
      assert.doesNotMatch(response.headers.get("set-cookie") ?? "", /auth-token=base64-/);
    }
    assert.deepEqual(exchanges, []);
  });

  await t.test("an external return URL falls back to the dashboard", async () => {
    const login = new URL("/login?next=//other.example", site);
    const finish = await start(login, "/dashboard");
    const response = await finish({ code: "valid", next: "//other.example" });
    assert.equal(location(response).href, site.origin + "/dashboard");
  });

  await t.test("the skill download requires sign-in even with a successful checkout URL", async () => {
    const status = await fetch(new URL("/api/skill", site), { redirect: "error" });
    assert.match(status.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(await status.json(), { action: "buy" });
    const response = await fetch(new URL(SKILL_DOWNLOAD, site), { redirect: "manual" });
    assert.equal(location(response).pathname, "/login");
    assert.equal(location(response).searchParams.get("next"), SKILL_DOWNLOAD);
    const thanks = await fetch(new URL(SKILL_THANKS + "?status=succeeded&payment_id=pay_test", site));
    const html = await thanks.text();
    assert.match(html, /Sign in to download/);
    assert.doesNotMatch(html, /Download your skill/);
  });

  for (const destination of [
    SKILL_THANKS,
    "/device?code=BCDF-GHJK",
    "/oauth/authorize?state=abc&redirect_uri=https%3A%2F%2Fclient.example%2Fcallback",
  ]) {
    for (const failure of ["cancelled", "expired"]) {
      await t.test(`${destination} after ${failure} sign-in`, async () => {
        exchanges.length = 0;
        const login = new URL("/login", site);
        login.searchParams.set("next", destination);
        const finish = await start(login, destination);
        const failed = await finish(failure === "cancelled" ? { error: "access_denied", code: "ignored" } : { code: "expired" });
        assert.deepEqual(exchanges, failure === "cancelled" ? [] : ["expired"]);
        assert.doesNotMatch(failed.headers.get("set-cookie") ?? "", /auth-token=base64-/);
        const retry = location(failed);
        assert.equal(retry.origin, site.origin);
        assert.equal(retry.pathname, "/login");
        assert.equal(retry.searchParams.get("error"), "google");
        assert.equal(retry.searchParams.get("next"), destination);

        const retryFinish = await start(retry, destination);
        const success = await retryFinish({ code: "valid" });
        assert.equal(location(success).href, site.origin + destination);
        assert.match(success.headers.get("set-cookie") ?? "", /auth-token=base64-/);
      });
    }
  }
});
