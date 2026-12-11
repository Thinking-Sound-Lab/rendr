import type { PaymentEvent } from "@rendr/core/account";

/*
 * Dodo's webhook payloads (https://docs.dodopayments.com/developer-resources/webhooks), already verified, as the
 * events top-ups understand (packages/core/src/account/top-ups.ts). Amounts are in the currency's smallest unit.
 */

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields {
  return typeof value === "object" && value !== null ? (value as Fields) : {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Disputes that may send the money back to the card, and those that keep it here. */
const TAKEN = new Set(["dispute.opened", "dispute.accepted", "dispute.lost", "dispute.expired"]);
const RESTORED = new Set(["dispute.won", "dispute.cancelled"]);

export function toPaymentEvent(payload: unknown): PaymentEvent {
  const event = fields(payload);
  const type = text(event.type) ?? "";
  const data = fields(event.data);
  const paymentId = text(data.payment_id);
  if (type === "payment.succeeded" && paymentId) {
    return {
      kind: "paid",
      paymentId,
      topUpId: text(fields(data.metadata).top_up_id),
      currency: text(data.currency) ?? "",
      totalCents: count(data.total_amount) ?? 0,
      taxCents: count(data.tax) ?? 0,
    };
  }
  const refundId = text(data.refund_id);
  if (type === "refund.succeeded" && refundId && paymentId) {
    return { kind: "refunded", refundId, paymentId, cents: count(data.amount) };
  }
  const disputeId = text(data.dispute_id);
  if (disputeId && paymentId && TAKEN.has(type)) return { kind: "dispute-taken", disputeId, paymentId };
  if (disputeId && paymentId && RESTORED.has(type)) return { kind: "dispute-restored", disputeId, paymentId };
  return { kind: "ignored", type };
}
