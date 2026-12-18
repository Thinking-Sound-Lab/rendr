import { isPlan, PLAN_IDS, PRICES, type Currency, type PaymentEvent, type Plan, type Subscription, type SupabaseAccountStore } from "@rendr/core/account";
import { client } from "./dodo.ts";

export function subscriptionsEnabled() {
  return process.env.RENDR_SUBSCRIPTIONS === "on";
}

/**
 * Rupee plans are on sale once RENDR_RUPEES is on, after each plan's Dodo product has its price for India
 * (`pnpm --filter @rendr/site dodo:india`). Renewals and upgrades of rupee plans are credited either way.
 */
export function rupeesEnabled() {
  return process.env.RENDR_RUPEES === "on";
}

/**
 * What a visitor pays in: rupees in India, from the country Vercel saw the request come from, and US dollars
 * everywhere else. Payments check the country again (`paid`), so a visitor elsewhere can't keep a rupee plan.
 */
export function currencyFor(country: string | undefined): Currency {
  return country === "IN" && rupeesEnabled() ? "INR" : "USD";
}

/**
 * Each plan's one Dodo product. It's priced in dollars, with a localized price for India in rupees (pricing mode
 * by_country), which Dodo charges when the checkout's billing country is India.
 */
export function products() {
  const ids = PLAN_IDS.map(plan => process.env[`DODO_${plan.toUpperCase()}_PRODUCT_ID`]?.trim());
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) throw new Error("Configure three distinct Dodo monthly products.");
  return Object.fromEntries(PLAN_IDS.map((plan, index) => [plan, ids[index]])) as Record<Plan, string>;
}

function isCurrency(value: unknown): value is Currency {
  return value === "USD" || value === "INR";
}

type Store = Pick<SupabaseAccountStore, "saveCheckout" | "reserveUpgrade" | "applyPeriod" | "syncSubscription" | "reverseSubscription">;
type User = { id: string; email: string };

/** Site actions get their user and subscription from our authenticated account, never from form fields. */
export function subscriptions(store: Store, fetchFn?: typeof fetch) {
  const dodo = client(fetchFn);
  async function paid(paymentId: string, subscriptionId: string, renewed: boolean) {
    const payment = await dodo.payments.retrieve(paymentId);
    if (payment.payment_id !== paymentId || payment.subscription_id !== subscriptionId ||
        payment.status !== "succeeded" || payment.includes_usage ||
        !["new", "renewal", "plan_change"].includes(payment.charge_type ?? "")) return "mismatch";
    if (renewed && payment.charge_type !== "renewal") return "mismatch";
    if (payment.charge_type === "new" && !payment.checkout_session_id) return "mismatch";
    if (payment.charge_type === "renewal" && !renewed) return "awaiting-renewal";
    const period = payment.service_periods?.[0];
    if (!period || payment.service_periods.length !== 1 || period.subscription_id !== subscriptionId ||
        !Number.isFinite(Date.parse(period.starts_at)) || !Number.isFinite(Date.parse(period.ends_at))) return "mismatch";
    if (Date.parse(period.ends_at) <= Date.now()) return "stale";
    const sub = await dodo.subscriptions.retrieve(subscriptionId);
    const ids = products();
    const plan = PLAN_IDS.find(key => ids[key] === sub.product_id);
    const currency = sub.currency;
    if (!plan || !isCurrency(currency)) return "mismatch";
    // Rupees only from India: billed to an Indian address, and with a card issued there (UPI and net banking are).
    if (currency === "INR" && (payment.billing?.country !== "IN" || (payment.card_issuing_country ?? "IN") !== "IN")) return "mismatch";
    if (sub.subscription_id !== subscriptionId || sub.customer.customer_id !== payment.customer.customer_id ||
        payment.currency !== currency || sub.currency !== currency || sub.quantity !== 1 || sub.payment_frequency_interval !== "Month" ||
        sub.payment_frequency_count !== 1 || sub.recurring_pre_tax_amount !== PRICES[currency][plan].amount ||
        sub.tax_inclusive || sub.trial_period_days || sub.on_demand || !Number.isSafeInteger(payment.total_amount) ||
        !Number.isSafeInteger(payment.tax ?? 0) || (payment.tax ?? 0) < 0) return "mismatch";
    if (sub.status === "pending") throw new Error("Awaiting activation");
    if (sub.status !== "active") return "inactive";
    const result = await store.applyPeriod({
      plan, currency, customerId: sub.customer.customer_id, subscriptionId, paymentId,
      isUpgrade: payment.charge_type === "plan_change",
      session: payment.charge_type === "new" ? payment.checkout_session_id ?? null : null,
      totalCents: payment.total_amount, netCents: payment.total_amount - (payment.tax ?? 0),
      starts: period.starts_at, ends: period.ends_at, cancelling: sub.cancel_at_next_billing_date,
    });
    // A plan change can race the new product becoming visible or the initial checkout webhook.
    if (result === "unknown" || (result === "mismatch" && payment.charge_type === "plan_change")) {
      throw new Error("Subscription change is not reconciled yet");
    }
    return result;
  }

  return {
    async checkout(user: User, plan: Plan, currency: Currency, returnUrl: string) {
      if (!subscriptionsEnabled() || !isPlan(plan) || (currency === "INR" && !rupeesEnabled())) throw new Error("Subscriptions unavailable");
      // Dodo charges the product's price for India when the billing country is India, which the buyer can't change.
      const india = currency === "INR";
      const session = await dodo.checkoutSessions.create({
        product_cart: [{ product_id: products()[plan], quantity: 1 }],
        customer: { email: user.email }, billing_currency: currency, return_url: returnUrl,
        ...(india && { billing_address: { country: "IN" } }),
        feature_flags: {
          allow_discount_code: false, allow_currency_selection: false, allow_customer_editing_email: false,
          ...(india && { allow_customer_editing_country: false }),
        },
      });
      if (!session.checkout_url) throw new Error("No subscription checkout URL");
      return store.saveCheckout(user.id, session.session_id, plan, session.checkout_url, currency);
    },
    async upgrade(current: Subscription, target: Plan) {
      const currency = current.currency ?? "USD";
      if (!subscriptionsEnabled() || current.status !== "active" || current.cancelling || current.until <= Date.now() ||
          PRICES[currency][target].amount <= PRICES[currency][current.plan].amount) throw new Error("Cannot upgrade this subscription");
      const ids = products();
      const live = await dodo.subscriptions.retrieve(current.subscriptionId);
      if (live.product_id !== ids[current.plan] || live.customer.customer_id !== current.customerId ||
          live.status !== "active" || live.cancel_at_next_billing_date) throw new Error("Subscription changed");
      if (!(await store.reserveUpgrade(current.subscriptionId, current.plan, current.until))) {
        throw new Error("Upgrade pending or plan changed");
      }
      await dodo.subscriptions.changePlan(current.subscriptionId, {
        product_id: ids[target], quantity: 1, proration_billing_mode: "difference_immediately",
        effective_at: "immediately", on_payment_failure: "prevent_change",
      }, { headers: { "Idempotency-Key": `rendr-${current.subscriptionId}-${current.until}-${target}` }, maxRetries: 0 });
    },
    async portal(current: Subscription, returnUrl: string) {
      return (await dodo.customers.customerPortal.create(current.customerId, { return_url: returnUrl, send_email: false })).link;
    },
    /** Called only after signature verification. Undefined delegates to legacy top-ups. */
    async event(payload: unknown, event: PaymentEvent): Promise<string | undefined> {
      const { type, data } = payload as { type?: string; data?: { subscription_id?: string; payment_id?: string } };
      const id = data?.subscription_id;
      if (id && typeof id === "string" && type?.startsWith("subscription.")) {
        if (type === "subscription.renewed" && data.payment_id) return paid(data.payment_id, id, true);
        // Read current state instead of letting an old cancellation undo a newer renewal.
        const sub = await dodo.subscriptions.retrieve(id);
        await store.syncSubscription(id, sub.status, sub.cancel_at_next_billing_date);
        return "synced";
      }
      if (event.kind === "ignored") return undefined;
      if (event.kind === "paid") return id ? paid(event.paymentId, id, false) : undefined;
      const result = await store.reverseSubscription(event.paymentId, event.kind,
        event.kind === "refunded" ? event.refundId : event.disputeId, event.kind === "refunded" ? event.cents : undefined);
      if (result !== "unknown") return result;
      // Do not acknowledge an early reversal until its credit exists.
      const payment = await dodo.payments.retrieve(event.paymentId);
      if (payment.subscription_id && payment.service_periods?.some(p => Date.parse(p.ends_at) > Date.now())) {
        throw new Error("Subscription payment pending");
      }
      return undefined;
    },
  };
}
