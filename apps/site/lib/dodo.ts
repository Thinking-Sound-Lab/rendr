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

function client(fetchFn?: typeof fetch): DodoPayments {
  const environment = process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? "live_mode" : "test_mode";
  return new DodoPayments({
    bearerToken: setting("DODO_PAYMENTS_API_KEY"),
    webhookKey: setting("DODO_PAYMENTS_WEBHOOK_KEY"),
    environment,
    ...(fetchFn ? { fetch: fetchFn } : {}),
  });
}

/** Top-ups' payment provider, on Dodo. Tests pass `fetch` to see what's sent. */
export function dodoPayments(options: { fetch?: typeof fetch } = {}): Payments {
  const dodo = client(options.fetch);
  const product = setting("DODO_TOP_UP_PRODUCT_ID");
  return {
    async createCheckout({ topUpId, amountCents, email, returnUrl }) {
      const session = await dodo.checkoutSessions.create({
        product_cart: [{ product_id: product, quantity: 1, amount: amountCents }],
        customer: { email },
        metadata: { top_up_id: topUpId },
        return_url: returnUrl,
        // Balances are US dollars, and a top-up is credited only when it was paid in them (TopUps), so the buyer
        // can't switch the checkout to another currency.
        billing_currency: "USD",
        feature_flags: { allow_discount_code: false, allow_currency_selection: false },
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
