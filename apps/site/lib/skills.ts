import { SKILLS, type PaymentEvent, type SupabaseAccountStore } from "@rendr/core/account";
import { EVENTS, eventId, type Analytics } from "@rendr/core/analytics";

import { client } from "./dodo.ts";
import { siteAnalytics } from "./posthog.ts";

/**
 * rendr's skills, bought once for $29 (core's SKILLS): one Dodo product, a one-time payment of $29 in US dollars, with
 * no price for other countries. Its id is DODO_SKILLS_PRODUCT_ID.
 */
export function skillsProduct(): string {
  const id = configuredProduct();
  if (!id) throw new Error("DODO_SKILLS_PRODUCT_ID isn't set. See apps/site/.env.example.");
  return id;
}

/** The skills' product, or undefined while it isn't set up: then no payment is the skills', and none is looked up. */
function configuredProduct(): string | undefined {
  return process.env.DODO_SKILLS_PRODUCT_ID?.trim() || undefined;
}

type Store = Pick<SupabaseAccountStore, "saveSkillsCheckout" | "applySkillsPayment" | "reverseSkillsPayment">;
type User = { id: string; email: string };

/** Outcomes that recorded a purchase, or found it recorded. */
const RECORDED = new Set(["credited", "twice", "duplicate"]);

/**
 * Selling the skills: a checkout bound to the signed-in account, and Dodo's webhooks for its payment, refunds and
 * disputes. A payment counts only once Dodo says it succeeded, for this product alone, at $29 in US dollars before tax,
 * through one of rendr's checkouts (apply_skills_payment checks the checkout and the price again).
 */
export function skills(store: Store, fetchFn?: typeof fetch, analytics: Analytics = siteAnalytics()) {
  const dodo = client(fetchFn);

  /**
   * Records a payment if it's for the skills. Undefined when it isn't (a plan's, or an old top-up's), so the webhook
   * hands it on.
   */
  async function record(paymentId: string, product: string): Promise<string | undefined> {
    const payment = await dodo.payments.retrieve(paymentId);
    const cart = payment.product_cart ?? [];
    if (payment.subscription_id || !cart.some((item) => item.product_id === product)) return undefined;
    const tax = payment.tax ?? 0;
    if (payment.payment_id !== paymentId || payment.status !== "succeeded" || !payment.checkout_session_id ||
        cart.length !== 1 || cart[0]!.quantity !== 1 || payment.currency !== "USD" ||
        !Number.isSafeInteger(payment.total_amount) || !Number.isSafeInteger(tax) || tax < 0 ||
        payment.total_amount - tax !== SKILLS.amount) return "mismatch";
    const result = await store.applySkillsPayment({
      paymentId, session: payment.checkout_session_id, currency: "USD",
      totalCents: payment.total_amount, netCents: payment.total_amount - tax,
    });
    const userId = payment.metadata?.rendr_user;
    if ((result === "credited" || result === "twice") && typeof userId === "string") {
      await analytics.capture({
        userId, event: EVENTS.skillsBought, id: eventId(EVENTS.skillsBought, paymentId),
        properties: { currency: "USD", amount: SKILLS.usd, twice: result === "twice" },
        set: { skills: true },
      });
    }
    return result;
  }

  return {
    /**
     * The checkout page for the skills: one started in the last 15 minutes and not paid yet, or a new one. Null when the
     * account owns them already.
     */
    async checkout(user: User, returnUrl: string): Promise<string | null> {
      const session = await dodo.checkoutSessions.create({
        product_cart: [{ product_id: skillsProduct(), quantity: 1 }],
        customer: { email: user.email }, return_url: returnUrl,
        // Analytics only: the account is the one the checkout was saved for, never this.
        metadata: { rendr_user: user.id },
        // $29 everywhere: the product has no other price, and the buyer can't switch currency.
        billing_currency: "USD",
        feature_flags: { allow_discount_code: false, allow_currency_selection: false, allow_customer_editing_email: false },
      });
      if (!session.checkout_url) throw new Error("No skills checkout URL");
      return store.saveSkillsCheckout(user.id, session.session_id, session.checkout_url);
    },

    /** Called only after signature verification. Undefined when the event isn't about the skills. */
    async event(event: PaymentEvent): Promise<string | undefined> {
      // Without the product set up there's nothing to match, so old top-ups' refunds and disputes still go through.
      const product = configuredProduct();
      if (event.kind === "ignored" || !product) return undefined;
      // An old top-up names itself; anything else may be the skills.
      if (event.kind === "paid") return event.topUpId ? undefined : record(event.paymentId, product);
      const reverse = () => store.reverseSkillsPayment(event.paymentId, event.kind,
        event.kind === "refunded" ? event.refundId : event.disputeId, event.kind === "refunded" ? event.cents : undefined);
      const result = await reverse();
      if (result !== "unknown") return result;
      // Not recorded: its payment's webhook hasn't come yet, or it isn't the skills'. Record the payment, then reverse.
      const recorded = await record(event.paymentId, product);
      if (recorded === undefined) return undefined;
      // A payment that didn't match, or wasn't made through a checkout of rendr's, gave nothing to take back.
      return RECORDED.has(recorded) ? reverse() : "unpaid";
    },
  };
}
