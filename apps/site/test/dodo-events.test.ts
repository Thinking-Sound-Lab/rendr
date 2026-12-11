import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { test } from "node:test";

import { toPaymentEvent } from "../lib/dodo-events.ts";

const SECRET = randomBytes(24);
process.env.DODO_PAYMENTS_API_KEY = "test-key";
process.env.DODO_PAYMENTS_WEBHOOK_KEY = `whsec_${SECRET.toString("base64")}`;
process.env.DODO_TOP_UP_PRODUCT_ID = "pdt_top_up";
const { dodoPayments, verifyWebhook } = await import("../lib/dodo.ts");

/** Signs a body as Dodo does (Standard Webhooks: HMAC-SHA256 over "id.timestamp.body"). */
function signed(body: string, id = "msg_1", timestamp = Math.floor(Date.now() / 1000)): Headers {
  const signature = createHmac("sha256", SECRET).update(`${id}.${timestamp}.${body}`).digest("base64");
  return new Headers({ "webhook-id": id, "webhook-timestamp": String(timestamp), "webhook-signature": `v1,${signature}` });
}

test("a payment, a refund and disputes become top-up events", () => {
  assert.deepEqual(
    toPaymentEvent({
      type: "payment.succeeded",
      data: { payload_type: "Payment", payment_id: "pay_1", metadata: { top_up_id: "t-1" }, currency: "USD", total_amount: 1180, tax: 180, checkout_session_id: "cks_1" },
    }),
    { kind: "paid", paymentId: "pay_1", topUpId: "t-1", currency: "USD", totalCents: 1180, taxCents: 180 },
  );
  assert.deepEqual(
    toPaymentEvent({ type: "payment.succeeded", data: { payment_id: "pay_2", metadata: {}, currency: "USD", total_amount: 1000, tax: null } }),
    { kind: "paid", paymentId: "pay_2", topUpId: undefined, currency: "USD", totalCents: 1000, taxCents: 0 },
  );
  assert.deepEqual(toPaymentEvent({ type: "refund.succeeded", data: { refund_id: "ref_1", payment_id: "pay_1", amount: 590 } }), {
    kind: "refunded",
    refundId: "ref_1",
    paymentId: "pay_1",
    cents: 590,
  });
  assert.deepEqual(toPaymentEvent({ type: "refund.succeeded", data: { refund_id: "ref_2", payment_id: "pay_1", amount: null } }).kind, "refunded");
  for (const type of ["dispute.opened", "dispute.accepted", "dispute.lost", "dispute.expired"]) {
    assert.deepEqual(toPaymentEvent({ type, data: { dispute_id: "dsp_1", payment_id: "pay_1", amount: "10.00" } }), { kind: "dispute-taken", disputeId: "dsp_1", paymentId: "pay_1" }, type);
  }
  for (const type of ["dispute.won", "dispute.cancelled"]) {
    assert.deepEqual(toPaymentEvent({ type, data: { dispute_id: "dsp_1", payment_id: "pay_1" } }), { kind: "dispute-restored", disputeId: "dsp_1", paymentId: "pay_1" }, type);
  }
});

test("anything else is ignored", () => {
  assert.deepEqual(toPaymentEvent({ type: "dispute.challenged", data: { dispute_id: "dsp_1", payment_id: "pay_1" } }), { kind: "ignored", type: "dispute.challenged" });
  assert.deepEqual(toPaymentEvent({ type: "payment.failed", data: { payment_id: "pay_1" } }), { kind: "ignored", type: "payment.failed" });
  assert.deepEqual(toPaymentEvent({ type: "payment.succeeded", data: {} }), { kind: "ignored", type: "payment.succeeded" });
  assert.deepEqual(toPaymentEvent(null), { kind: "ignored", type: "" });
});

test("only a body Dodo signed is trusted", () => {
  const body = JSON.stringify({ type: "payment.succeeded", data: { payment_id: "pay_1" } });
  assert.equal((verifyWebhook(body, signed(body)) as { type: string }).type, "payment.succeeded");
  assert.throws(() => verifyWebhook(body.replace("pay_1", "pay_9"), signed(body)), "a changed body");
  assert.throws(() => verifyWebhook(body, new Headers()), "no signature");
  assert.throws(() => verifyWebhook(body, signed(body, "msg_1", Math.floor(Date.now() / 1000) - 3600)), "an hour-old signature");
});

test("a top-up's checkout is in US dollars, and the buyer can't switch its currency or add a discount", async () => {
  let sent: Record<string, unknown> | undefined;
  const fake: typeof fetch = async (_url, init) => {
    sent = JSON.parse(String(init?.body));
    return Response.json({ session_id: "cks_1", checkout_url: "https://checkout.dodopayments.com/session/cks_1" });
  };
  const checkout = await dodoPayments({ fetch: fake }).createCheckout({ topUpId: "t-1", amountCents: 2500, email: "ada@example.com", returnUrl: "https://rendr.example/dashboard?top_up=t-1" });
  assert.equal(checkout.sessionId, "cks_1");
  assert.equal(sent?.billing_currency, "USD");
  assert.deepEqual(sent?.feature_flags, { allow_discount_code: false, allow_currency_selection: false });
  assert.deepEqual(sent?.product_cart, [{ product_id: "pdt_top_up", quantity: 1, amount: 2500 }]);
});
