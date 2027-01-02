import type { Subscription } from "@rendr/core/account";
import type DodoPayments from "dodopayments";
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "dodopayments";

import { client } from "./dodo.ts";
import { planOptions } from "./plan-options.ts";
import { SKILL_LINKS, SKILL_THANKS, type SkillAction } from "./skill-links.ts";

/*
 * The five skills, in one zip (packages/cli/scripts/animation-skill.ts builds it), sold together once beside the plans (app/(account)/welcome/plan), to a signed-in account. They're one Dodo
 * product with the zip attached (`pnpm skill:build`), so Dodo takes the payment, emails the buyer their download, lets
 * them fetch it again and takes the download away on a refund. Dodo keeps the orders; the webhook only counts each sale (skillSale).
 *
 * Buyers keep the version they bought, and plans get the updates (through the rendr command). A new version is a new
 * entitlement on the same product, with its zip under the same name. Removing a file from an entitlement takes it from the
 * people who bought it too.
 */

export type SkillAccess =
  | { state: "none" | "processing" | "unavailable" }
  | { state: "ready"; url: string };

/** A later subscription never replaces the standalone copy the buyer owns. */
export function skillAction(state: SkillAccess["state"], subscription?: Subscription, now = Date.now()): SkillAction {
  if (state === "ready") return "download";
  if (state !== "none") return state;
  const { current, canChoose } = planOptions(subscription, now);
  return current ? "included" : canChoose ? "buy" : "billing";
}

/**
 * Where "Download" leads. A plan has the skills in it, so someone on one goes to set them up there. Anyone else without a
 * purchase may have paid a moment ago, so they go to check, not to a checkout.
 */
export function downloadLocation(access: SkillAccess, subscription?: Subscription, now = Date.now()): string {
  if (access.state === "ready") return access.url;
  const action = skillAction(access.state, subscription, now);
  return action === "buy" ? SKILL_THANKS : SKILL_LINKS[action].href;
}

/** Never log SDK messages, responses or request URLs. They can contain buyer data and signed links. */
export function skillErrorCode(error: unknown): string {
  if (error instanceof APIConnectionTimeoutError) return "timeout";
  if (error instanceof APIConnectionError) return "connection";
  if (error instanceof APIError && typeof error.status === "number") return `http-${error.status}`;
  if (error instanceof SyntaxError || error instanceof TypeError) return "invalid-response";
  return "unexpected";
}

/**
 * Dodo keeps the orders, including purchases made before the site offered downloads. Its payment search
 * matches substrings in several fields, so check the exact account id we put on the one-time checkout.
 * The payment's own grant gives the version bought, even after the product on sale changes.
 * Only the download route uses the temporary URL. Never cache it or put it in a page.
 */
export async function skillAccess(userId: string, fetchFn?: typeof fetch): Promise<SkillAccess> {
  if (!userId) return { state: "unavailable" };
  try {
    const dodo = client(fetchFn).withOptions({ fetchOptions: { cache: "no-store" }, timeout: 5000, maxRetries: 0 });
    // Dodo supports searching payment metadata with q, which this SDK version doesn't yet name.
    const query = { q: userId, page_size: 100 };
    let state: "none" | "processing" | "unavailable" = "none";
    for await (const payment of dodo.payments.list(query)) {
      if (payment.metadata?.skill_user_id !== userId || payment.subscription_id || payment.subscription_ids?.length) continue;
      if (payment.refund_status === "full") continue;
      if (payment.status === "processing" && state === "none") state = "processing";
      if (payment.status !== "succeeded") continue;

      // A paid order without a working download needs help, never another checkout.
      state = "unavailable";
      if (payment.dispute_status && !["dispute_won", "dispute_cancelled"].includes(payment.dispute_status)) continue;
      const customer = payment.customer.customer_id;
      for await (const grant of dodo.customers.listEntitlementGrants(customer, { integration_type: "digital_files" })) {
        if (grant.customer_id !== customer || !grant.payment_id || grant.payment_id !== payment.payment_id ||
            grant.integration_type !== "digital_files" || grant.status !== "Delivered" || grant.revoked_at) continue;
        const file = grant.digital_product_delivery?.files.find(f => f.filename === "rendr-skills.zip");
        if (file && new URL(file.download_url).protocol === "https:") return { state: "ready", url: file.download_url };
      }
    }
    return { state };
  } catch (error) {
    console.error("rendr: couldn't verify the skill purchase with Dodo", skillErrorCode(error));
    return { state: "unavailable" };
  }
}

/** A checkout page for the skill, billed to the buyer's account email. Tests pass `fetch` to see what's sent. */
export async function skillCheckout(origin: string, buyer: { id: string; email: string }, fetchFn?: typeof fetch): Promise<string | undefined> {
  const product = process.env.DODO_SKILL_PRODUCT_ID?.trim();
  if (!product) throw new Error("DODO_SKILL_PRODUCT_ID isn't set. See apps/site/.env.example.");
  if (!buyer.email) throw new Error("The account has no email to send the skill to.");
  // A tab opened before the payment may still have a Buy button.
  if ((await skillAccess(buyer.id, fetchFn)).state !== "none") return undefined;
  const session = await client(fetchFn).checkoutSessions.create({
    product_cart: [{ product_id: product, quantity: 1 }],
    customer: { email: buyer.email },
    metadata: { skill_user_id: buyer.id },
    return_url: origin + SKILL_THANKS,
    billing_currency: "USD",
    feature_flags: { allow_discount_code: false, allow_currency_selection: false, allow_customer_editing_email: false },
  });
  if (!session.checkout_url) throw new Error(`Dodo made checkout ${session.session_id} without a page`);
  return session.checkout_url;
}

/**
 * The sale in one of Dodo's verified webhooks: a one-time payment from a checkout made above, which names the buyer. The
 * product isn't checked, so a sale still counts if DODO_SKILL_PRODUCT_ID ever changes.
 */
export function skillSale(payload: unknown): { paymentId: string; userId: string; cents: number; currency: string } | undefined {
  const { type, data } = payload as { type?: unknown; data?: Partial<DodoPayments.Payment> };
  const userId = data?.metadata?.skill_user_id;
  if (type !== "payment.succeeded" || !data?.payment_id || typeof userId !== "string" || !userId) return undefined;
  if (data.subscription_id || data.subscription_ids?.length) return undefined;
  return { paymentId: data.payment_id, userId, cents: (data.total_amount ?? 0) - (data.tax ?? 0), currency: data.currency ?? "" };
}
