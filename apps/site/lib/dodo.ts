import type { Payments } from "@rendr/core/account";
import DodoPayments from "dodopayments";

/*
 * Dodo Payments, rendr's merchant of record, for top-ups. The settings are in .env.example. A top-up is a checkout for
 * the one Pay What You Want product (DODO_TOP_UP_PRODUCT_ID), with its amount set by rendr; Dodo's webhook then says
 * it was paid (app/api/dodo/webhook).
 */

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} isn't set. See apps/site/.env.example.`);
  return value;
}

function client(): DodoPayments {
  const environment = process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? "live_mode" : "test_mode";
  return new DodoPayments({ bearerToken: setting("DODO_PAYMENTS_API_KEY"), webhookKey: setting("DODO_PAYMENTS_WEBHOOK_KEY"), environment });
}

/** Top-ups' payment provider, on Dodo. */
export function dodoPayments(): Payments {
  const dodo = client();
  const product = setting("DODO_TOP_UP_PRODUCT_ID");
  return {
    async createCheckout({ topUpId, amountCents, email, returnUrl }) {
      const session = await dodo.checkoutSessions.create({
        product_cart: [{ product_id: product, quantity: 1, amount: amountCents }],
        customer: { email },
        metadata: { top_up_id: topUpId },
        return_url: returnUrl,
        feature_flags: { allow_discount_code: false },
      });
      if (!session.checkout_url) throw new Error(`Dodo made checkout ${session.session_id} without a page`);
      return { sessionId: session.session_id, url: session.checkout_url };
    },
    async paymentSession(paymentId) {
      const payment = await dodo.payments.retrieve(paymentId);
      return payment.checkout_session_id ?? undefined;
    },
  };
}

/** The payload of a webhook Dodo signed (Standard Webhooks). Throws when the signature doesn't match the body. */
export function verifyWebhook(body: string, headers: Headers): unknown {
  return client().webhooks.unwrap(body, {
    headers: {
      "webhook-id": headers.get("webhook-id") ?? "",
      "webhook-signature": headers.get("webhook-signature") ?? "",
      "webhook-timestamp": headers.get("webhook-timestamp") ?? "",
    },
  });
}
