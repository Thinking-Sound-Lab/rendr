import assert from "node:assert/strict";
import { test } from "node:test";

import { SKILL_CENTS, SKILL_OFFER } from "../lib/skill-price.ts";
import { skillCheckout, skillSale } from "../lib/skill.ts";

const BUYER = { id: "mia", email: "mia@example.com" };

test("buying the skill opens a one-time Dodo checkout billed to the buyer's account", async (t) => {
  const before = { ...process.env };
  t.after(() => { process.env = before; });
  Object.assign(process.env, { DODO_PAYMENTS_API_KEY: "key", DODO_PAYMENTS_WEBHOOK_KEY: "whsec_a2V5", DODO_PAYMENTS_ENVIRONMENT: "test_mode" });
  let sent: Record<string, unknown> = {};
  const dodo: typeof fetch = async (_url, init) => {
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
  // The home page's strip says how much this is off the price the skill goes up to.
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
