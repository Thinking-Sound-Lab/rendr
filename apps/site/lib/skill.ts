import type DodoPayments from "dodopayments";

import { client } from "./dodo.ts";

/*
 * The 3D animation skill, sold once beside the plans (app/(account)/welcome/plan), to a signed-in account. It's one Dodo product with the zip
 * attached (`pnpm skill:build`), so Dodo takes the payment, emails the buyer their download, lets them fetch it again and
 * takes the download away on a refund. Dodo keeps the orders; the webhook only counts each sale (skillSale).
 *
 * Buyers keep the version they bought, and plans get the updates (through the rendr command). Dodo always hands out an
 * entitlement's current file, so a new version is a new product, never a new file on the old one.
 */

/** Where Dodo sends a buyer back to, with `payment_id` and `status` added. */
export const SKILL_THANKS = "/product/3d-animation-skill/thanks";

function productId(): string | undefined {
  return process.env.DODO_SKILL_PRODUCT_ID?.trim() || undefined;
}

/** A checkout page for the skill, billed to the buyer's account email. Tests pass `fetch` to see what's sent. */
export async function skillCheckout(origin: string, buyer: { id: string; email: string }, fetchFn?: typeof fetch): Promise<string> {
  const product = productId();
  if (!product) throw new Error("DODO_SKILL_PRODUCT_ID isn't set. See apps/site/.env.example.");
  if (!buyer.email) throw new Error("The account has no email to send the skill to.");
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

/** The sale in one of Dodo's verified webhooks: a payment for the skill's product, from a checkout made above. */
export function skillSale(payload: unknown): { paymentId: string; userId: string; cents: number; currency: string } | undefined {
  const { type, data } = payload as { type?: unknown; data?: Partial<DodoPayments.Payment> };
  const userId = data?.metadata?.skill_user_id;
  if (type !== "payment.succeeded" || !data?.payment_id || typeof userId !== "string" || !userId) return undefined;
  const product = productId();
  if (!product || !data.product_cart?.some(item => item.product_id === product)) return undefined;
  return { paymentId: data.payment_id, userId, cents: (data.total_amount ?? 0) - (data.tax ?? 0), currency: data.currency ?? "" };
}
