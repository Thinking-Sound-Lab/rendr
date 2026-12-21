import { skills } from "../../../../lib/skills.ts";
import { subscriptions } from "../../../../lib/subscriptions.ts";
import { MICROS_PER_USD, TopUps } from "@rendr/core/account";
import { EVENTS, eventId } from "@rendr/core/analytics";

import { accountStore } from "../../../../lib/accounts";
import { dodoPayments, verifyWebhook } from "../../../../lib/dodo";
import { toPaymentEvent } from "../../../../lib/dodo-events";
import { track } from "../../../../lib/posthog.ts";

export const dynamic = "force-dynamic";

/**
 * Dodo's webhook: payments, refunds and disputes for plans, then for the skills bought once, then for old top-ups. Only
 * this adds a plan, the skills or money to a balance. Answers 500 when the
 * change couldn't be saved, so Dodo delivers it again; each event changes a balance at most once however often it
 * comes. Not behind answer() (lib/api.ts): it isn't the rendr command calling.
 */
export async function POST(request: Request) {
  const body = await request.text();
  let payload: unknown;
  try {
    payload = verifyWebhook(body, request.headers);
  } catch {
    return Response.json({ error: "That isn't signed by Dodo." }, { status: 401 });
  }
  const event = toPaymentEvent(payload);
  try {
    const store = accountStore();
    const subscription = await subscriptions(store).event(payload, event);
    if (subscription !== undefined) {
      if (subscription === "mismatch" || subscription === "conflict") console.error("rendr: check subscription payment", request.headers.get("webhook-id"), subscription);
      return Response.json({ received: true, outcome: subscription });
    }
    const bought = await skills(store).event(event);
    if (bought !== undefined) {
      // Nothing was recorded for a payment that doesn't match, and a second purchase is someone's to refund.
      if (bought === "mismatch" || bought === "unknown" || bought === "twice") {
        console.error("rendr: check skills payment", request.headers.get("webhook-id"), bought);
      }
      return Response.json({ received: true, outcome: bought });
    }
    const outcome = await new TopUps({ store, payments: dodoPayments() }).apply(event);
    if (outcome === "credited" && event.kind === "paid" && event.topUpId) {
      const topUp = await store.topUp(event.topUpId).catch(() => undefined);
      if (topUp) {
        await track({
          event: EVENTS.toppedUp, userId: topUp.userId, id: eventId(EVENTS.toppedUp, event.paymentId),
          properties: { usd: topUp.amountMicros / MICROS_PER_USD },
          set: { prepaid: true },
        });
      }
    }
    if (outcome === "mismatch" && event.kind === "paid") {
      console.error(`rendr: Dodo payment ${event.paymentId} doesn't match top-up ${event.topUpId}; nothing was added. Look at it in Dodo and Supabase.`);
    }
    return Response.json({ received: true, outcome });
  } catch (error) {
    console.error("rendr: couldn't apply a Dodo webhook", error);
    return Response.json({ error: "rendr couldn't save that. Deliver it again." }, { status: 500 });
  }
}
