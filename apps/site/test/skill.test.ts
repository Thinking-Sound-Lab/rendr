import assert from "node:assert/strict";
import { test } from "node:test";

import { SKILL_CENTS, skillCheckout } from "../lib/skill.ts";

test("buying the skill opens a one-time Dodo checkout that needs no rendr account", async (t) => {
  const before = { ...process.env };
  t.after(() => { process.env = before; });
  Object.assign(process.env, { DODO_PAYMENTS_API_KEY: "key", DODO_PAYMENTS_WEBHOOK_KEY: "whsec_a2V5", DODO_PAYMENTS_ENVIRONMENT: "test_mode" });
  let sent: Record<string, unknown> = {};
  const dodo: typeof fetch = async (_url, init) => {
    sent = JSON.parse(String(init?.body));
    return Response.json({ session_id: "cks_1", checkout_url: "https://test.checkout.dodopayments.com/session/cks_1" });
  };
  delete process.env.DODO_SKILL_PRODUCT_ID;
  await assert.rejects(skillCheckout("https://rendr.example", dodo), /DODO_SKILL_PRODUCT_ID/);

  process.env.DODO_SKILL_PRODUCT_ID = "pdt_skill";
  assert.equal(await skillCheckout("https://rendr.example", dodo), "https://test.checkout.dodopayments.com/session/cks_1");
  assert.deepEqual(sent.product_cart, [{ product_id: "pdt_skill", quantity: 1 }]);
  assert.equal(sent.return_url, "https://rendr.example/product/3d-animation-skill/thanks");
  assert.equal(sent.billing_currency, "USD");
  assert.equal(sent.customer, undefined);
  assert.equal(SKILL_CENTS, 1_500);
});
