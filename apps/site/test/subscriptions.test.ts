import assert from "node:assert/strict";
import { test } from "node:test";
import type { PaidPeriod, Subscription } from "@rendr/core/account";
import type { AnalyticsEvent } from "@rendr/core/analytics";
import { subscriptions } from "../lib/subscriptions.ts";
import { toPaymentEvent } from "../lib/dodo-events.ts";

Object.assign(process.env, {
  DODO_PAYMENTS_API_KEY: "test", DODO_PAYMENTS_WEBHOOK_KEY: "test", DODO_PAYMENTS_ENVIRONMENT: "test_mode",
  RENDR_SUBSCRIPTIONS: "on", DODO_CREATOR_PRODUCT_ID: "creator_sku",
  DODO_PRO_PRODUCT_ID: "pro_sku", DODO_STUDIO_PRODUCT_ID: "studio_sku",
});

function fixture() {
  const until = Date.now() + 25 * 86400000;
  const current: Subscription = {
    plan: "creator", subscriptionId: "sub_1", customerId: "cus_1", until, status: "active", credits: 125, cancelling: false,
  };
  const sub = {
    subscription_id: "sub_1", customer: { customer_id: "cus_1" }, product_id: "creator_sku", currency: "USD", quantity: 1,
    payment_frequency_interval: "Month", payment_frequency_count: 1, recurring_pre_tax_amount: 1900,
    status: "active", cancel_at_next_billing_date: false, tax_inclusive: false, trial_period_days: 0, on_demand: false,
  };
  const payment = {
    subscription_id: "sub_1", customer: { customer_id: "cus_1" }, payment_id: "pay_1", status: "succeeded",
    charge_type: "new", currency: "USD", checkout_session_id: "checkout", total_amount: 2000, tax: 100,
    service_periods: [{ subscription_id: "sub_1", starts_at: new Date(Date.now()-86400000).toISOString(), ends_at: new Date(until).toISOString() }],
  };
  const requests: Request[] = [];
  const grants: PaidPeriod[] = [];
  const statuses: unknown[] = [];
  const sessions: unknown[] = [];
  const tracked: AnalyticsEvent[] = [];
  let pending = false;
  const service = subscriptions({
    async reserveUpgrade() {
      if (pending) return false;
      pending = true;
      return true;
    },
    async applyPeriod(period) { grants.push(period); return "credited"; },
    async saveCheckout(...args) { sessions.push(args); return args[3]; },
    async syncSubscription(...args) { statuses.push(args); },
    async reverseSubscription() { return "applied"; },
    async subscriptionOwner(id) { return id === "sub_1" ? "user-1" : undefined; },
  }, async (input, init) => {
    const r = new Request(input, init);
    requests.push(r);
    if (r.url.endsWith("/payments/pay_1")) return Response.json(payment);
    if (r.url.endsWith("/subscriptions/sub_1")) return Response.json(sub);
    if (r.url.endsWith("/checkouts")) return Response.json({ session_id: "checkout", checkout_url: "https://checkout.example" });
    if (r.url.includes("change-plan")) return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  }, { capture: async (one) => void tracked.push(one) });
  const event = (type: string) => {
    const body = { type, data: { payment_id: "pay_1", subscription_id: "sub_1" } };
    return service.event(body, toPaymentEvent(body));
  };
  return { current, service, requests, grants, sessions, sub, payment, statuses, event, tracked };
}

test("checkout binds the signed-in account to one fixed-price product and grants nothing", async () => {
  const { service, sessions, requests, grants } = fixture();
  await service.checkout({ id: "user", email: "a@example.com" }, "creator", "https://site.example");
  assert.deepEqual(sessions, [["user", "checkout", "creator", "https://checkout.example"]]);
  const body = await requests[0]!.json();
  assert.deepEqual(body.product_cart, [{ product_id: "creator_sku", quantity: 1 }]);
  assert.equal(body.billing_currency, "USD");
  assert.equal(body.feature_flags.allow_discount_code, false);
  assert.equal(grants.length, 0);
});

test("only a verified payment or renewal can issue credits, with tax removed", async () => {
  const { event, statuses, grants, payment, sub } = fixture();
  assert.equal(await event("subscription.active"), "synced");
  assert.deepEqual(statuses, [["sub_1", "active", false]]);
  assert.equal(grants.length, 0);
  assert.equal(await event("payment.succeeded"), "credited");
  assert.equal(grants[0]?.session, "checkout");
  assert.equal(grants[0]?.netCents, 1900);
  assert.equal(grants[0]?.isUpgrade, false);
  payment.charge_type = "renewal";
  assert.equal(await event("payment.succeeded"), "awaiting-renewal");
  assert.equal(await event("subscription.renewed"), "credited");
  assert.equal(grants[1]?.session, null);
  assert.equal(grants[1]?.isUpgrade, false);
  sub.customer.customer_id = "other";
  assert.equal(await event("subscription.renewed"), "mismatch");
  sub.customer.customer_id = "cus_1";
  payment.currency = "EUR";
  assert.equal(await event("subscription.renewed"), "mismatch");
  payment.currency = "USD";
  payment.service_periods[0]!.subscription_id = "other";
  assert.equal(await event("subscription.renewed"), "mismatch");
  assert.equal(grants.length, 2);
});

test("upgrade charges the price difference and waits for the payment webhook", async () => {
  const { current, service, requests, grants, event, sub, payment } = fixture();
  await assert.rejects(service.upgrade(current, "creator"));
  await service.upgrade(current, "pro");
  assert.match(requests.at(-1)!.headers.get("Idempotency-Key") ?? "", /rendr-sub_1/);
  assert.deepEqual(await requests.at(-1)!.json(), {
    product_id: "pro_sku", quantity: 1, proration_billing_mode: "difference_immediately",
    effective_at: "immediately", on_payment_failure: "prevent_change",
  });
  await assert.rejects(service.upgrade(current, "studio"), /pending/);
  assert.equal(requests.filter(r => r.method === "POST").length, 1);
  assert.equal(grants.length, 0);
  Object.assign(sub, { product_id: "pro_sku", recurring_pre_tax_amount: 4900 });
  Object.assign(payment, { charge_type: "plan_change", total_amount: 3540, tax: 540 });
  const end = new Date(current.until + 67_000).toISOString();
  payment.service_periods[0]!.ends_at = end;
  assert.equal(await event("payment.succeeded"), "credited");
  assert.equal(grants.at(0)?.isUpgrade, true);
  assert.equal(grants.at(0)?.ends, end);
  assert.equal(grants.at(0)?.netCents, 3000);
});

test("analytics hears of each paid period and status change, with the plan, kind and price before tax", async () => {
  const { event, payment, tracked } = fixture();
  await event("subscription.active");
  await event("payment.succeeded");
  payment.charge_type = "renewal";
  await event("subscription.renewed");
  assert.deepEqual(tracked.map((one) => [one.event, one.userId, one.properties?.kind ?? one.properties?.status]), [
    ["subscription status changed", "user-1", "active"],
    ["subscription paid", "user-1", "new"],
    ["subscription paid", "user-1", "renewal"],
  ]);
  assert.deepEqual(tracked[1]!.properties, { plan: "creator", kind: "new", usd: 19, monthly_credits: 400 });
  assert.equal(tracked[1]!.set!.plan, "creator");
});
