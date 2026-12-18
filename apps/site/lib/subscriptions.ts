import { isPlan, PLAN_IDS, PRICES, type Currency, type PaymentEvent, type Plan, type Subscription, type SupabaseAccountStore } from "@rendr/core/account";
import { EVENTS, eventId, type Analytics } from "@rendr/core/analytics";
import { client } from "./dodo.ts";
import { siteAnalytics } from "./posthog.ts";

export function subscriptionsEnabled() {
  return process.env.RENDR_SUBSCRIPTIONS === "on";
}

/**
 * The prices to show a visitor: rupees if Vercel places them in India, dollars elsewhere. Only for showing: Dodo
 * decides what a checkout charges, from its billing address.
 */
export function currencyFor(country: string | undefined): Currency {
  return country === "IN" ? "INR" : "USD";
}

/**
 * Each plan's one Dodo product, priced in dollars, with a localized price for India in rupees (pricing mode by_country,
 * set by `pnpm --filter @rendr/site dodo:india`). Dodo charges rupees to a checkout billed to India, and dollars to
 * every other: adaptive currency is off in rendr's Dodo account, so nothing is converted.
 */
export function products() {
  const ids = PLAN_IDS.map(plan => process.env[`DODO_${plan.toUpperCase()}_PRODUCT_ID`]?.trim());
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) throw new Error("Configure three distinct Dodo monthly products.");
  return Object.fromEntries(PLAN_IDS.map((plan, index) => [plan, ids[index]])) as Record<Plan, string>;
}

function isCurrency(value: unknown): value is Currency {
  return value === "USD" || value === "INR";
}

type Store = Pick<SupabaseAccountStore, "saveCheckout" | "reserveUpgrade" | "applyPeriod" | "syncSubscription" | "reverseSubscription"> &
  Partial<Pick<SupabaseAccountStore, "subscriptionOwner">>;
type User = { id: string; email: string };

/** Site actions get their user and subscription from our authenticated account, never from form fields. */
export function subscriptions(store: Store, fetchFn?: typeof fetch, analytics: Analytics = siteAnalytics()) {
  const dodo = client(fetchFn);
  /** Product analytics for a subscription's account; nothing if it isn't recorded yet. */
  async function record(subscriptionId: string, event: Omit<Parameters<Analytics["capture"]>[0], "userId">) {
    const userId = await store.subscriptionOwner?.(subscriptionId).catch(() => undefined);
    if (userId) await analytics.capture({ ...event, userId });
  }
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
    if (result === "credited") {
      const kind = payment.charge_type === "new" ? "new" : payment.charge_type === "renewal" ? "renewal" : "upgrade";
      await record(subscriptionId, {
        event: EVENTS.subscribed,
        id: eventId(EVENTS.subscribed, paymentId),
        // Before tax, in the currency paid: USD, or INR for India.
        properties: { plan, kind, currency, amount: (payment.total_amount - (payment.tax ?? 0)) / 100, monthly_credits: PRICES[currency][plan].credits },
        set: { plan, currency, subscription_status: "active", subscription_cancelling: sub.cancel_at_next_billing_date },
      });
    }
    return result;
  }

  return {
    async checkout(user: User, plan: Plan, returnUrl: string) {
      if (!subscriptionsEnabled() || !isPlan(plan)) throw new Error("Subscriptions unavailable");
      const session = await dodo.checkoutSessions.create({
        product_cart: [{ product_id: products()[plan], quantity: 1 }],
        customer: { email: user.email }, return_url: returnUrl,
        feature_flags: { allow_discount_code: false, allow_currency_selection: false, allow_customer_editing_email: false },
      });
      if (!session.checkout_url) throw new Error("No subscription checkout URL");
      return store.saveCheckout(user.id, session.session_id, plan, session.checkout_url);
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
      const { type, data, timestamp } = payload as { type?: string; timestamp?: unknown; data?: { subscription_id?: string; payment_id?: string } };
      const id = data?.subscription_id;
      if (id && typeof id === "string" && type?.startsWith("subscription.")) {
        if (type === "subscription.renewed" && data.payment_id) return paid(data.payment_id, id, true);
        // Read current state instead of letting an old cancellation undo a newer renewal.
        const sub = await dodo.subscriptions.retrieve(id);
        // Only a real change is an event: Dodo sends several webhooks for one (subscription.active and .updated, say).
        const owner = await store.syncSubscription(id, sub.status, sub.cancel_at_next_billing_date);
        if (owner) await analytics.capture({
          userId: owner,
          event: EVENTS.subscriptionChanged,
          // A redelivered webhook carries the same timestamp, so PostHog keeps one.
          ...(typeof timestamp === "string" ? { id: eventId(EVENTS.subscriptionChanged, id, type, timestamp) } : {}),
          properties: { type, status: sub.status, cancelling: sub.cancel_at_next_billing_date },
          set: { subscription_status: sub.status, subscription_cancelling: sub.cancel_at_next_billing_date },
        });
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
