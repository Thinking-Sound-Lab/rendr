import { client } from "./dodo.ts";

/*
 * The 3D animation skill, sold once on its own: no rendr account, plan or credits. It's one Dodo product with the zip
 * attached (`pnpm skill:build`), so Dodo takes the payment, emails the buyer their download, lets them fetch it again and
 * takes the download away on a refund. Nothing is stored here, and the webhook passes over its payments.
 *
 * Buyers keep the version they bought, and plans get the updates (through the rendr command). Dodo always hands out an
 * entitlement's current file, so a new version is a new product, never a new file on the old one.
 */

/** Before tax, the same everywhere. The Dodo product's price is what's charged: change both together. */
export const SKILL_CENTS = 1_500;
export const SKILL_PRICE = `$${SKILL_CENTS / 100}`;

/**
 * The Christmas offer the home page's popup shows (components/christmas-offer.tsx), which stops showing by itself once
 * December 31 is over everywhere. It says the price goes up then, so it must: raise SKILL_CENTS and Dodo's price to
 * `regular` on January 1, and take the offer out.
 */
export const SKILL_OFFER = { regular: "$29", lastDay: "December 31", ends: Date.parse("2027-01-01T12:00:00Z") } as const;

/** Where Dodo sends a buyer back to, with `payment_id` and `status` added. */
export const SKILL_THANKS = "/product/3d-animation-skill/thanks";

/** A checkout page for the skill, where the buyer gives their email. Tests pass `fetch` to see what's sent. */
export async function skillCheckout(origin: string, fetchFn?: typeof fetch): Promise<string> {
  const product = process.env.DODO_SKILL_PRODUCT_ID?.trim();
  if (!product) throw new Error("DODO_SKILL_PRODUCT_ID isn't set. See apps/site/.env.example.");
  const session = await client(fetchFn).checkoutSessions.create({
    product_cart: [{ product_id: product, quantity: 1 }],
    return_url: origin + SKILL_THANKS,
    billing_currency: "USD",
    feature_flags: { allow_discount_code: false, allow_currency_selection: false },
  });
  if (!session.checkout_url) throw new Error(`Dodo made checkout ${session.session_id} without a page`);
  return session.checkout_url;
}
