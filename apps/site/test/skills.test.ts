import assert from "node:assert/strict";
import { test } from "node:test";
import type { SkillsPayment } from "@rendr/core/account";
import type { AnalyticsEvent } from "@rendr/core/analytics";

import { toPaymentEvent } from "../lib/dodo-events.ts";
import { skills } from "../lib/skills.ts";

Object.assign(process.env, {
  DODO_PAYMENTS_API_KEY: "test", DODO_PAYMENTS_WEBHOOK_KEY: "test", DODO_PAYMENTS_ENVIRONMENT: "test_mode",
  DODO_SKILLS_PRODUCT_ID: "skills_sku",
});

/** Dodo's side and rendr's store, in memory: the store answers as apply_skills_payment and reverse_skills_payment do. */
function fixture() {
  const payment = {
    payment_id: "pay_1", status: "succeeded", currency: "USD", total_amount: 3190, tax: 290,
    checkout_session_id: "checkout", subscription_id: null as string | null,
    product_cart: [{ product_id: "skills_sku", quantity: 1 }], metadata: { rendr_user: "user-1" },
  };
  const requests: Request[] = [];
  const sessions: unknown[][] = [];
  const recorded: SkillsPayment[] = [];
  const reversed: unknown[][] = [];
  const tracked: AnalyticsEvent[] = [];
  let owned = false;
  const service = skills({
    async saveSkillsCheckout(...args) {
      sessions.push(args);
      return owned ? null : args[2];
    },
    async applySkillsPayment(paid) {
      if (recorded.some((one) => one.paymentId === paid.paymentId)) return "duplicate";
      recorded.push(paid);
      const twice = owned;
      owned = true;
      return twice ? "twice" : "credited";
    },
    async reverseSkillsPayment(...args) {
      if (!recorded.some((one) => one.paymentId === args[0])) return "unknown";
      reversed.push(args);
      return "applied";
    },
  }, async (input, init) => {
    const request = new Request(input, init);
    requests.push(request);
    if (request.url.endsWith("/payments/pay_1")) return Response.json(payment);
    if (request.url.endsWith("/checkouts")) return Response.json({ session_id: "checkout", checkout_url: "https://checkout.example" });
    return new Response(null, { status: 404 });
  }, { capture: async (one) => void tracked.push(one) });
  const event = (type: string, data: Record<string, unknown> = {}) => {
    const body = { type, data: { payment_id: "pay_1", ...data } };
    return service.event(toPaymentEvent(body));
  };
  return { service, payment, requests, sessions, recorded, reversed, tracked, event, own: () => (owned = true) };
}

test("the checkout is the one $29 product in US dollars, bound to the signed-in account, and grants nothing", async () => {
  const { service, sessions, requests, recorded, own } = fixture();
  assert.equal(await service.checkout({ id: "user-1", email: "a@example.com" }, "https://site.example/back"), "https://checkout.example");
  assert.deepEqual(sessions, [["user-1", "checkout", "https://checkout.example"]]);
  const body = await requests[0]!.json();
  assert.deepEqual(body.product_cart, [{ product_id: "skills_sku", quantity: 1 }]);
  assert.equal(body.billing_currency, "USD", "$29 everywhere, India included");
  assert.equal(body.return_url, "https://site.example/back");
  assert.equal(body.feature_flags.allow_currency_selection, false);
  assert.equal(body.feature_flags.allow_discount_code, false);
  assert.equal(recorded.length, 0);
  own();
  assert.equal(await service.checkout({ id: "user-1", email: "a@example.com" }, "https://site.example/back"), null, "nothing to buy once owned");
});

test("only a succeeded payment of the skills alone, at $29 before tax in dollars, is recorded, once", async () => {
  const { event, payment, recorded, tracked } = fixture();
  payment.status = "processing";
  assert.equal(await event("payment.succeeded"), "mismatch");
  payment.status = "succeeded";
  Object.assign(payment, { currency: "INR", total_amount: 290000, tax: 0 });
  assert.equal(await event("payment.succeeded"), "mismatch", "dollars only");
  Object.assign(payment, { currency: "USD", total_amount: 2000, tax: 100 });
  assert.equal(await event("payment.succeeded"), "mismatch", "not the price");
  Object.assign(payment, { total_amount: 3190, tax: 290 });
  payment.product_cart = [{ product_id: "skills_sku", quantity: 2 }];
  assert.equal(await event("payment.succeeded"), "mismatch", "two of them");
  payment.product_cart = [{ product_id: "skills_sku", quantity: 1 }];
  assert.equal(recorded.length, 0);
  assert.equal(await event("payment.succeeded"), "credited");
  assert.equal(await event("payment.succeeded"), "duplicate");
  assert.deepEqual(recorded, [{ paymentId: "pay_1", session: "checkout", currency: "USD", totalCents: 3190, netCents: 2900 }]);
  assert.deepEqual(tracked.map((one) => [one.event, one.userId, one.properties]), [["skills bought", "user-1", { currency: "USD", amount: 29, twice: false }]]);
});

test("payments that aren't the skills' go on to plans' and top-ups' handling", async () => {
  const { event, payment, recorded } = fixture();
  assert.equal(await event("payment.succeeded", { metadata: { top_up_id: "top-up" } }), undefined, "an old top-up names itself");
  payment.product_cart = [{ product_id: "top_up_sku", quantity: 1 }];
  assert.equal(await event("payment.succeeded"), undefined);
  payment.product_cart = [{ product_id: "skills_sku", quantity: 1 }];
  payment.subscription_id = "sub_1";
  assert.equal(await event("payment.succeeded"), undefined, "a plan's payment");
  assert.equal(await event("subscription.active"), undefined);
  assert.equal(recorded.length, 0);
});

test("refunds and disputes reverse a recorded purchase; one arriving first records the payment, then reverses it", async () => {
  const { event, recorded, reversed } = fixture();
  assert.equal(await event("refund.succeeded", { refund_id: "ref_1", amount: 3190 }), "applied");
  assert.equal(recorded.length, 1, "recorded first");
  assert.deepEqual(reversed, [["pay_1", "refunded", "ref_1", 3190]]);
  assert.equal(await event("dispute.opened", { dispute_id: "dp_1" }), "applied");
  assert.equal(await event("dispute.won", { dispute_id: "dp_1" }), "applied");
  assert.deepEqual(reversed.slice(1), [["pay_1", "dispute-taken", "dp_1", undefined], ["pay_1", "dispute-restored", "dp_1", undefined]]);

  const other = fixture();
  other.payment.total_amount = 1000;
  assert.equal(await other.event("refund.succeeded", { refund_id: "ref_1", amount: 1000 }), "unpaid", "a payment that gave nothing has nothing to take back");
  assert.deepEqual(other.reversed, []);
  const plan = fixture();
  plan.payment.subscription_id = "sub_1";
  assert.equal(await plan.event("refund.succeeded", { refund_id: "ref_2", amount: 1900 }), undefined, "not the skills'");
});

test("without the skills' product set up, refunds and disputes of old top-ups go on untouched", async (t) => {
  const { event, requests, reversed } = fixture();
  const product = process.env.DODO_SKILLS_PRODUCT_ID;
  delete process.env.DODO_SKILLS_PRODUCT_ID;
  t.after(() => void (process.env.DODO_SKILLS_PRODUCT_ID = product));
  assert.equal(await event("refund.succeeded", { refund_id: "ref_1", amount: 1000 }), undefined);
  assert.equal(await event("dispute.opened", { dispute_id: "dp_1" }), undefined);
  assert.equal(await event("payment.succeeded"), undefined);
  assert.deepEqual([requests.length, reversed.length], [0, 0], "nothing asked of Dodo or the store");
});
