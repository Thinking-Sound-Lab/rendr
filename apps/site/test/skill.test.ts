import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import type { Subscription } from "@rendr/core/account";
import { APIConnectionError, APIConnectionTimeoutError } from "dodopayments";

import { BUY_SKILL, SKILL_DOWNLOAD, SKILL_LINKS, SKILL_THANKS } from "../lib/skill-links.ts";
import { SKILL_CENTS, SKILL_OFFER } from "../lib/skill-price.ts";
import { downloadLocation, skillAccess, skillAction, skillCheckout, skillErrorCode, skillSale } from "../lib/skill.ts";

const BUYER = { id: "mia", email: "mia@example.com" };

function settings(t: TestContext) {
  const before = { ...process.env };
  t.after(() => { process.env = before; });
  Object.assign(process.env, { DODO_PAYMENTS_API_KEY: "key", DODO_PAYMENTS_WEBHOOK_KEY: "whsec_a2V5", DODO_PAYMENTS_ENVIRONMENT: "test_mode" });
  process.env.DODO_SKILL_PRODUCT_ID = "pdt_skill";
}

test("buying the skill opens a one-time Dodo checkout billed to the buyer's account", async (t) => {
  settings(t);
  let sent: Record<string, unknown> = {};
  const dodo: typeof fetch = async (_url, init) => {
    if (init?.method === "GET") return Response.json({ items: [] });
    sent = JSON.parse(String(init?.body));
    return Response.json({ session_id: "cks_1", checkout_url: "https://test.checkout.dodopayments.com/session/cks_1" });
  };
  delete process.env.DODO_SKILL_PRODUCT_ID;
  await assert.rejects(skillCheckout("https://rendr.example", BUYER, dodo), /DODO_SKILL_PRODUCT_ID/);

  process.env.DODO_SKILL_PRODUCT_ID = "pdt_skill";
  assert.equal(await skillCheckout("https://rendr.example", BUYER, dodo), "https://test.checkout.dodopayments.com/session/cks_1");
  assert.deepEqual(sent.product_cart, [{ product_id: "pdt_skill", quantity: 1 }]);
  assert.equal(sent.return_url, "https://rendr.example/product/3d-animation-skill/thanks");
  assert.equal(sent.billing_currency, "USD");
  assert.deepEqual(sent.customer, { email: "mia@example.com" });
  assert.deepEqual(sent.metadata, { skill_user_id: "mia" });
  assert.equal((sent.feature_flags as Record<string, unknown>).allow_customer_editing_email, false);
  await assert.rejects(skillCheckout("https://rendr.example", { ...BUYER, email: "" }, dodo), /email/);
  assert.equal(SKILL_CENTS, 1_500);
  // The sale banner says how much this is off the price the skill goes up to.
  assert.equal(SKILL_OFFER.regular, "$30");
  assert.equal(SKILL_OFFER.percentOff, 50);
});

test("a paid webhook is a skill sale when an account's skill checkout made it, whichever version it sold", () => {
  const data = {
    payment_id: "pay_1", total_amount: 1_770, tax: 270, currency: "USD", subscription_id: null, subscription_ids: [],
    metadata: { skill_user_id: "mia" }, product_cart: [{ product_id: "pdt_older_version", quantity: 1 }],
  };
  assert.deepEqual(skillSale({ type: "payment.succeeded", data }), { paymentId: "pay_1", userId: "mia", cents: 1_500, currency: "USD" });
  assert.equal(skillSale({ type: "payment.failed", data }), undefined);
  assert.equal(skillSale({ type: "payment.succeeded", data: { ...data, metadata: {} } }), undefined);
  assert.equal(skillSale({ type: "payment.succeeded", data: { ...data, metadata: { top_up_id: "t1" } } }), undefined);
  assert.equal(skillSale({ type: "payment.succeeded", data: { ...data, subscription_id: "sub_1" } }), undefined);
  assert.equal(skillSale({ type: "payment.succeeded", data: { ...data, subscription_ids: ["sub_1"] } }), undefined);
  assert.equal(skillSale({ type: "subscription.active" }), undefined);
});

const paid = {
  status: "succeeded", payment_id: "pay_1", customer: { customer_id: "cus_1" },
  metadata: { skill_user_id: BUYER.id }, subscription_ids: [],
};
const file = { filename: "rendr-skills.zip", download_url: "https://files.example/v1.zip?signature=temporary" };
const delivered = {
  status: "Delivered", integration_type: "digital_files", customer_id: "cus_1", payment_id: "pay_1",
  digital_product_delivery: { files: [file] },
};

/** The SDK requests another page until one is empty. Keep the real query and pagination in the tests. */
function orders(payments: object[], grants: object[]) {
  const requests: string[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(`${init?.method} ${url.pathname}`);
    assert.equal(init?.cache, "no-store");
    const page = Number(url.searchParams.get("page_number") ?? 1);
    if (url.pathname === "/payments") {
      assert.equal(url.searchParams.get("q"), BUYER.id);
      return Response.json({ items: payments.slice(page - 1, page) });
    }
    assert.equal(url.pathname, "/customers/cus_1/entitlement-grants");
    assert.equal(url.searchParams.get("integration_type"), "digital_files");
    return Response.json({ items: grants.slice(page - 1, page) });
  };
  return { fetchFn, requests };
}

test("an existing buyer gets their own version across pages and cannot check out again from a stale form", async t => {
  settings(t);
  const { fetchFn, requests } = orders(
    [{ ...paid, metadata: { skill_user_id: "mia2" } }, paid],
    [{ ...delivered, payment_id: "pay_other" }, delivered],
  );
  assert.deepEqual(await skillAccess(BUYER.id, fetchFn), { state: "ready", url: file.download_url });
  assert.equal(await skillCheckout("https://rendr.example", BUYER, fetchFn), undefined);
  assert.equal(requests.length, 8);
  assert.ok(requests.every(req => req.startsWith("GET ")));
});

test("search hits alone never grant a download, and fully refunded orders no longer count", async t => {
  settings(t);
  const { fetchFn, requests } = orders([
    { ...paid, metadata: { skill_user_id: "mia2" } }, { ...paid, metadata: {} },
    { ...paid, subscription_id: "sub_1" }, { ...paid, subscription_ids: ["sub_1"] },
    { ...paid, status: "failed" }, { ...paid, refund_status: "full" },
  ], [delivered]);
  assert.deepEqual(await skillAccess(BUYER.id, fetchFn), { state: "none" });
  assert.ok(requests.every(req => req === "GET /payments"));
});

test("a paid order with missing, revoked or unrelated files never offers another checkout", async t => {
  settings(t);
  const { fetchFn, requests } = orders([paid], [
    { ...delivered, status: "Pending" }, { ...delivered, status: "Revoked" }, { ...delivered, revoked_at: "2026-12-20" },
    { ...delivered, customer_id: "cus_else" }, { ...delivered, payment_id: "other" }, { ...delivered, integration_type: "license_key" },
    { ...delivered, digital_product_delivery: { files: [{ ...file, filename: "other.zip" }] } },
    { ...delivered, digital_product_delivery: { files: [{ ...file, download_url: "http://insecure.example" }] } },
  ]);
  assert.deepEqual(await skillAccess(BUYER.id, fetchFn), { state: "unavailable" });
  assert.equal(await skillCheckout("https://rendr.example", BUYER, fetchFn), undefined);
  assert.ok(requests.every(req => req.startsWith("GET ")));
});

test("processing payments, disputes and provider failures block checkout without granting access", async t => {
  settings(t);
  for (const [payment, state] of [
    [{ ...paid, status: "processing" }, "processing"],
    [{ ...paid, dispute_status: "dispute_lost" }, "unavailable"],
  ] as const) {
    const { fetchFn, requests } = orders([payment], [delivered]);
    assert.deepEqual(await skillAccess(BUYER.id, fetchFn), { state });
    assert.equal(await skillCheckout("https://rendr.example", BUYER, fetchFn), undefined);
    assert.ok(requests.every(req => req === "GET /payments"));
  }
  const methods: string[] = [];
  const offline: typeof fetch = async (_, init) => {
    methods.push(String(init?.method));
    return new Response(null, { status: 503 });
  };
  assert.equal(await skillCheckout("https://rendr.example", BUYER, offline), undefined);
  assert.deepEqual(methods, ["GET"]);
});

test("public skill links keep the original ZIP available to buyers who later subscribe", () => {
  const sub: Subscription = {
    subscriptionId: "sub", customerId: "customer", plan: "pro",
    status: "active", cancelling: false, credits: 0, until: 200,
  };
  const link = (state: Parameters<typeof skillAction>[0], plan?: Subscription) => SKILL_LINKS[skillAction(state, plan, 100)];
  assert.deepEqual(link("none"), { label: "Buy the skills", href: BUY_SKILL });
  assert.deepEqual(link("ready"), { label: "Download the skills", href: SKILL_DOWNLOAD });
  assert.deepEqual(link("ready", sub), link("ready"));
  assert.deepEqual(link("none", sub), { label: "Included in your plan", href: "/dashboard?tab=mcp#computer" });
  assert.equal(link("none", { ...sub, status: "cancelled" }), SKILL_LINKS.included);
  assert.equal(link("none", { ...sub, status: "cancelled", until: 100 }), SKILL_LINKS.buy);
  assert.equal(link("none", { ...sub, status: "on_hold" }), SKILL_LINKS.billing);
  assert.equal(link("processing", sub), SKILL_LINKS.processing);
  assert.equal(link("unavailable"), SKILL_LINKS.unavailable);

  // The download itself: a file for buyers, the setup steps for subscribers, and never a checkout.
  const url = "https://files.example/rendr-skills.zip";
  assert.equal(downloadLocation({ state: "ready", url }, sub, 100), url);
  assert.equal(downloadLocation({ state: "none" }, sub, 100), SKILL_LINKS.included.href);
  assert.equal(downloadLocation({ state: "none" }, { ...sub, status: "on_hold" }, 100), SKILL_LINKS.billing.href);
  for (const state of ["none", "processing", "unavailable"] as const) assert.equal(downloadLocation({ state }, undefined, 100), SKILL_THANKS);
});

test("skill verification logs the cause without buyer details or Dodo links", async t => {
  settings(t);
  const log = t.mock.method(console, "error", () => {});
  for (const status of [401, 429, 503]) {
    const failure = async () => Response.json({ message: BUYER.email, link: file.download_url }, { status });
    assert.equal((await skillAccess(BUYER.id, failure)).state, "unavailable");
    assert.deepEqual(log.mock.calls.at(-1)?.arguments, ["rendr: couldn't verify the skill purchase with Dodo", `http-${status}`]);
  }
  assert.equal(skillErrorCode(new APIConnectionTimeoutError({ message: BUYER.email })), "timeout");
  assert.equal(skillErrorCode(new APIConnectionError({ message: file.download_url })), "connection");
  assert.equal(skillErrorCode(new SyntaxError(file.download_url)), "invalid-response");
  assert.equal(skillErrorCode(new Error(BUYER.email)), "unexpected");
});
