import { randomUUID } from "node:crypto";

import { systemClock, type Clock } from "../cloud/clock.ts";
import { CloudError } from "../cloud/errors.ts";
import { formatUsd, MICROS_PER_USD } from "./money.ts";
import type { BalanceStore, TopUp } from "./store.ts";

/*
 * Prepaid top-ups: a person picks an amount on the dashboard, pays it through the payment provider's checkout (Dodo,
 * apps/site/lib/dodo.ts), and the provider's webhook adds it to their balance. Nothing here knows the provider: the
 * website turns its payloads into PaymentEvents. Only a webhook adds money, never the redirect back from checkout.
 */

/** The smallest top-up, $10. */
export const MIN_TOP_UP_CENTS = 1_000;
/** The largest single top-up, $1,000, which limits what a stolen card can do in one go. */
export const MAX_TOP_UP_CENTS = 100_000;
/** rendr starts a GPU machine only for an account with at least this much: $10. */
export const MIN_BALANCE_TO_START_MICROS = 10 * MICROS_PER_USD;

const MICROS_PER_CENT = MICROS_PER_USD / 100;

/** The payment provider, as top-ups need it. */
export interface Payments {
  /** A checkout page for one top-up, which sends the person to `returnUrl` once they've paid. */
  createCheckout(request: { topUpId: string; amountCents: number; email: string; returnUrl: string }): Promise<{ sessionId: string; url: string }>;
  /** The checkout session a payment was made through, asked of the provider itself; undefined if none. */
  paymentSession(paymentId: string): Promise<string | undefined>;
}

/** What the provider's webhook says happened. Amounts are in the smallest unit of the currency the customer paid in, which rendr's checkouts fix to US dollars. */
export type PaymentEvent =
  | { kind: "paid"; paymentId: string; topUpId?: string; currency: string; totalCents: number; taxCents: number }
  /** `cents` absent: the whole payment. */
  | { kind: "refunded"; refundId: string; paymentId: string; cents?: number }
  /** A dispute was opened, accepted, lost or expired: the money may go back to the card. */
  | { kind: "dispute-taken"; disputeId: string; paymentId: string }
  /** A dispute was won or withdrawn: the money stays. */
  | { kind: "dispute-restored"; disputeId: string; paymentId: string }
  | { kind: "ignored"; type: string };

export type PaymentOutcome =
  | "credited"
  | "already"
  | "mismatch"
  | "taken-back"
  | "restored"
  | "duplicate"
  /** A refund or dispute of a payment that added nothing (one that didn't match its top-up): nothing comes off. */
  | "not-credited"
  | "unknown"
  | "ignored";

/** Throws unless `cents` is whole dollars from $10 to $1,000. */
export function checkTopUpCents(cents: number): void {
  if (!Number.isInteger(cents) || cents % 100 !== 0 || cents < MIN_TOP_UP_CENTS || cents > MAX_TOP_UP_CENTS) {
    throw new CloudError(
      "invalid",
      `A top-up is whole dollars from ${formatUsd(MIN_TOP_UP_CENTS * MICROS_PER_CENT)} to ${formatUsd(MAX_TOP_UP_CENTS * MICROS_PER_CENT)}.`,
    );
  }
}

export interface TopUpsDeps {
  store: BalanceStore;
  payments: Payments;
  clock?: Clock;
}

export class TopUps {
  #store: BalanceStore;
  #payments: Payments;
  #clock: Clock;

  constructor(deps: TopUpsDeps) {
    this.#store = deps.store;
    this.#payments = deps.payments;
    this.#clock = deps.clock ?? systemClock;
  }

  /**
   * Starts a top-up of `amountCents` for `user`: records it as pending and returns the checkout page to send them to.
   * `siteUrl` is the website's own address; checkout comes back to its dashboard, which says how the top-up went.
   */
  async start(user: { id: string; email: string }, amountCents: number, siteUrl: string): Promise<{ topUpId: string; url: string }> {
    checkTopUpCents(amountCents);
    const id = randomUUID();
    await this.#store.addTopUp({ id, userId: user.id, amountMicros: amountCents * MICROS_PER_CENT, createdAt: this.#clock.now() });
    const returnUrl = new URL("/dashboard", siteUrl);
    returnUrl.searchParams.set("top_up", id);
    const checkout = await this.#payments.createCheckout({ topUpId: id, amountCents, email: user.email, returnUrl: returnUrl.toString() });
    // Saved before the page is handed out, so a payment can't arrive for a top-up that doesn't know its session yet.
    await this.#store.setTopUpSession(id, checkout.sessionId);
    return { topUpId: id, url: checkout.url };
  }

  /**
   * Applies what the provider's webhook said. Each event changes the balance at most once however often it's
   * delivered. "unknown": no top-up of rendr's matches it (another environment's, or not a top-up), so there's
   * nothing to retry. "mismatch": a payment that doesn't match its top-up, which adds nothing; someone must look.
   * Refunds and disputes take money back only from a top-up that added it ("not-credited" otherwise), so refunding a
   * mismatched payment, the usual way to settle one, costs the customer nothing.
   */
  async apply(event: PaymentEvent): Promise<PaymentOutcome> {
    const now = this.#clock.now();
    switch (event.kind) {
      case "ignored":
        return "ignored";
      case "paid": {
        const topUp = event.topUpId ? await this.#store.topUp(event.topUpId) : undefined;
        if (!topUp) return "unknown";
        if (topUp.status !== "pending") return "already";
        if (!(await this.#matches(topUp, event))) {
          await this.#store.markTopUpMismatch(topUp.id, event.paymentId);
          return "mismatch";
        }
        const outcome = await this.#store.creditTopUp(topUp.id, event.paymentId, event.totalCents, now);
        return outcome === "missing" ? "unknown" : outcome;
      }
      case "refunded": {
        const topUp = await this.#topUpFor(event.paymentId);
        if (!topUp) return "unknown";
        if (topUp.status !== "paid") return "not-credited";
        // The refund's share of what was paid, tax included, comes off what the top-up added, before tax.
        const paid = topUp.paidTotalCents ?? topUp.amountMicros / MICROS_PER_CENT;
        const micros = Math.round(((event.cents ?? paid) * topUp.amountMicros) / paid);
        return taken(await this.#store.takeBack(topUp.id, micros, "refund", `refund:${event.refundId}`, now));
      }
      case "dispute-taken": {
        const topUp = await this.#topUpFor(event.paymentId);
        if (!topUp) return "unknown";
        if (topUp.status !== "paid") return "not-credited";
        return taken(await this.#store.takeBack(topUp.id, topUp.amountMicros, "dispute", `dispute:${event.disputeId}`, now));
      }
      case "dispute-restored": {
        const topUp = await this.#topUpFor(event.paymentId);
        if (!topUp) return "unknown";
        if (topUp.status !== "paid") return "not-credited";
        const outcome = await this.#store.restoreTakeBack(topUp.id, `dispute:${event.disputeId}`, `dispute-restore:${event.disputeId}`, now);
        return outcome === "added" ? "restored" : outcome === "missing" ? "already" : "duplicate";
      }
    }
  }

  /**
   * The top-up a refund or dispute is about. A payment rendr hasn't recorded yet that the provider says came through
   * one of rendr's checkouts throws, so the webhook answers 500 and the event is delivered again: its payment.succeeded
   * is still on its way (or being retried), and answering "unknown" would lose the refund for good.
   */
  async #topUpFor(paymentId: string): Promise<TopUp | undefined> {
    const recorded = await this.#store.topUpByPayment(paymentId);
    if (recorded) return recorded;
    const session = await this.#payments.paymentSession(paymentId);
    const topUp = session ? await this.#store.topUpBySession(session) : undefined;
    if (topUp?.status === "pending") {
      throw new CloudError("busy", `Payment ${paymentId} for top-up ${topUp.id} isn't recorded yet. Deliver this event again after it.`);
    }
    return undefined;
  }

  /** The payment was made through this top-up's checkout, in US dollars, for its amount before tax. */
  async #matches(topUp: TopUp, event: Extract<PaymentEvent, { kind: "paid" }>): Promise<boolean> {
    if (event.currency.toUpperCase() !== "USD") return false;
    if (event.totalCents - event.taxCents !== topUp.amountMicros / MICROS_PER_CENT) return false;
    // The webhook's metadata says which top-up; the provider itself says which checkout the payment came through.
    return topUp.checkoutSessionId !== undefined && (await this.#payments.paymentSession(event.paymentId)) === topUp.checkoutSessionId;
  }
}

function taken(outcome: "added" | "duplicate" | "missing" | "unpaid"): PaymentOutcome {
  return outcome === "added" ? "taken-back" : outcome === "duplicate" ? "duplicate" : outcome === "unpaid" ? "not-credited" : "unknown";
}
