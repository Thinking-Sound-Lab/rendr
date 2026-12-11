import assert from "node:assert/strict";
import { test } from "node:test";

import { CloudError, TopUps, type PaymentEvent, type Payments } from "@rendr/core";

import { FakeClock } from "../cloud/fakes.ts";
import { MemoryAccountStore, SITE } from "./fakes.ts";

const MIA = { id: "user-mia", email: "mia@example.com" };

/** Dodo, as top-ups see it: checkouts it made, and which session each payment came through. */
class FakePayments implements Payments {
  checkouts: { topUpId: string; amountCents: number; email: string; returnUrl: string }[] = [];
  sessions = new Map<string, string>();

  async createCheckout(request: { topUpId: string; amountCents: number; email: string; returnUrl: string }) {
    this.checkouts.push(request);
    const sessionId = `cks_${this.checkouts.length}`;
    return { sessionId, url: `https://checkout.test/${sessionId}` };
  }

  async paymentSession(paymentId: string): Promise<string | undefined> {
    return this.sessions.get(paymentId);
  }
}

function world() {
  const store = new MemoryAccountStore();
  store.accounts.set(MIA.id, { userId: MIA.id, email: MIA.email, balanceMicros: 0 });
  const payments = new FakePayments();
  const topUps = new TopUps({ store, payments, clock: new FakeClock() });
  const balance = () => store.accounts.get(MIA.id)!.balanceMicros;
  /** Starts a top-up and has the person pay it: `paid` is the webhook event that follows. */
  const pay = async (cents: number, taxCents = 0) => {
    const { topUpId } = await topUps.start(MIA, cents, SITE);
    const paymentId = `pay_${topUpId.slice(0, 8)}`;
    payments.sessions.set(paymentId, store.topUpRows.get(topUpId)!.checkoutSessionId!);
    const paid: PaymentEvent = { kind: "paid", paymentId, topUpId, currency: "USD", totalCents: cents + taxCents, taxCents };
    return { topUpId, paymentId, paid };
  };
  return { store, payments, topUps, balance, pay };
}

test("a top-up is whole dollars from $10 to $1,000", async () => {
  const { topUps, store } = world();
  for (const cents of [999, 1050, 100_100, 10.5, -1000]) {
    await assert.rejects(topUps.start(MIA, cents, SITE), (error) => error instanceof CloudError && error.code === "invalid", String(cents));
  }
  assert.equal(store.topUpRows.size, 0, "nothing is recorded for an amount refused");
  for (const cents of [1000, 2500, 100_000]) await topUps.start(MIA, cents, SITE);
  assert.equal(store.topUpRows.size, 3);
});

test("starting one records it as pending, with its checkout, which comes back to the dashboard", async () => {
  const { topUps, store, payments } = world();
  const { topUpId, url } = await topUps.start(MIA, 2500, SITE);
  assert.equal(url, "https://checkout.test/cks_1");
  const row = store.topUpRows.get(topUpId)!;
  assert.deepEqual([row.status, row.amountMicros, row.checkoutSessionId], ["pending", 25_000_000, "cks_1"]);
  assert.deepEqual(payments.checkouts[0], { topUpId, amountCents: 2500, email: MIA.email, returnUrl: `${SITE}/dashboard?top_up=${topUpId}` });
});

test("a payment adds its top-up once, however often or at once the webhook delivers it", async () => {
  const { topUps, store, balance, pay } = world();
  const { paid } = await pay(1000, 180);
  const outcomes = await Promise.all([topUps.apply(paid), topUps.apply(paid)]);
  assert.deepEqual(outcomes.sort(), ["already", "credited"]);
  assert.equal(await topUps.apply(paid), "already");
  assert.equal(balance(), 10_000_000, "the amount before tax");
  assert.equal(store.entries.length, 1);
  assert.equal(store.entries[0]!.ref, `payment:${(paid as { paymentId: string }).paymentId}`);
});

test("a payment that doesn't match its top-up adds nothing", async () => {
  const cases: [string, (event: Extract<PaymentEvent, { kind: "paid" }>, payments: FakePayments) => void][] = [
    ["another currency", (event) => (event.currency = "EUR")],
    ["another amount", (event) => (event.totalCents += 100)],
    ["another checkout", (event, payments) => payments.sessions.set(event.paymentId, "cks_other")],
  ];
  for (const [why, change] of cases) {
    const { topUps, store, payments, balance, pay } = world();
    const { topUpId, paid } = await pay(1000);
    change(paid as Extract<PaymentEvent, { kind: "paid" }>, payments);
    assert.equal(await topUps.apply(paid), "mismatch", why);
    assert.equal(balance(), 0, why);
    assert.equal(store.topUpRows.get(topUpId)!.status, "mismatch", why);
    assert.equal(await topUps.apply(paid), "already", `${why}: a retry doesn't add it either`);
  }
});

test("refunding or disputing a payment that added nothing takes nothing off the balance", async () => {
  const { topUps, store, balance, pay } = world();
  store.accounts.get(MIA.id)!.balanceMicros = 50_000_000;
  const { paid } = await pay(2500);
  const payment = paid as Extract<PaymentEvent, { kind: "paid" }>;
  payment.totalCents += 100;
  assert.equal(await topUps.apply(payment), "mismatch");
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_1", paymentId: payment.paymentId }), "not-credited");
  assert.equal(await topUps.apply({ kind: "dispute-taken", disputeId: "dsp_1", paymentId: payment.paymentId }), "not-credited");
  assert.equal(await topUps.apply({ kind: "dispute-restored", disputeId: "dsp_1", paymentId: payment.paymentId }), "not-credited");
  assert.equal(balance(), 50_000_000, "the $25 never added isn't taken from the $50 they had");
  assert.equal(store.entries.length, 0);
});

test("a payment for no top-up of rendr's is left alone", async () => {
  const { topUps } = world();
  assert.equal(await topUps.apply({ kind: "paid", paymentId: "pay_x", topUpId: "nope", currency: "USD", totalCents: 1000, taxCents: 0 }), "unknown");
  assert.equal(await topUps.apply({ kind: "paid", paymentId: "pay_x", currency: "USD", totalCents: 1000, taxCents: 0 }), "unknown");
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_x", paymentId: "pay_x", cents: 100 }), "unknown");
  assert.equal(await topUps.apply({ kind: "ignored", type: "subscription.active" }), "ignored");
});

test("a refund takes back its share of what was paid, once, and never more than the top-up added", async () => {
  const { topUps, balance, pay } = world();
  const { paid, paymentId } = await pay(1000, 180);
  await topUps.apply(paid);
  // Half of what was paid, tax included, is half of what was added.
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_1", paymentId, cents: 590 }), "taken-back");
  assert.equal(balance(), 5_000_000);
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_1", paymentId, cents: 590 }), "duplicate");
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_2", paymentId, cents: 1180 }), "taken-back");
  assert.equal(balance(), 0, "capped at what's left of the top-up");
});

test("a refund that names no amount takes back the whole top-up", async () => {
  const { topUps, balance, pay } = world();
  const { paid, paymentId } = await pay(2500, 300);
  await topUps.apply(paid);
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_1", paymentId }), "taken-back");
  assert.equal(balance(), 0);
});

test("a dispute takes the top-up back, and a dispute won or withdrawn gives it back once", async () => {
  const { topUps, balance, pay } = world();
  const { paid, paymentId } = await pay(2500);
  await topUps.apply(paid);
  assert.equal(await topUps.apply({ kind: "dispute-taken", disputeId: "dsp_1", paymentId }), "taken-back");
  assert.equal(balance(), 0);
  assert.equal(await topUps.apply({ kind: "dispute-taken", disputeId: "dsp_1", paymentId }), "duplicate", "opened, then lost");
  assert.equal(await topUps.apply({ kind: "dispute-restored", disputeId: "dsp_1", paymentId }), "restored");
  assert.equal(balance(), 25_000_000);
  assert.equal(await topUps.apply({ kind: "dispute-restored", disputeId: "dsp_1", paymentId }), "duplicate");
  assert.equal(await topUps.apply({ kind: "dispute-restored", disputeId: "dsp_2", paymentId }), "already", "nothing was taken for it");
});

test("a refund and a dispute on one payment take back no more than it added, which can leave the balance below zero", async () => {
  const { topUps, store, balance, pay } = world();
  const { paid, paymentId } = await pay(1000);
  await topUps.apply(paid);
  // $8 of it was spent on GPU time before the dispute came.
  await store.addBalanceEntry(MIA.id, -8_000_000, "adjustment", "spent", 0);
  await topUps.apply({ kind: "refunded", refundId: "ref_1", paymentId, cents: 400 });
  await topUps.apply({ kind: "dispute-taken", disputeId: "dsp_1", paymentId });
  assert.equal(balance(), 2_000_000 - 10_000_000);
  assert.equal(store.topUpRows.get((paid as { topUpId: string }).topUpId)!.takenBackMicros, 10_000_000);
});

test("a refund delivered before its payment is recorded is delivered again, then taken back once the payment is", async () => {
  const { topUps, balance, pay } = world();
  const { paymentId, paid } = await pay(2500);
  const refund: PaymentEvent = { kind: "refunded", refundId: "ref_early", paymentId };
  await assert.rejects(topUps.apply(refund), (error) => error instanceof CloudError && error.code === "busy", "the webhook answers 500, so Dodo sends it again");
  assert.equal(await topUps.apply(paid), "credited");
  assert.equal(await topUps.apply(refund), "taken-back");
  assert.equal(balance(), 0);
  assert.equal(await topUps.apply({ kind: "refunded", refundId: "ref_other", paymentId: "pay_someone_elses" }), "unknown", "a payment that isn't rendr's is still unknown");
});

test("a dispute won before its opening arrives takes nothing when the opening does", async () => {
  const { topUps, balance, pay } = world();
  const { paymentId, paid } = await pay(2500);
  await topUps.apply(paid);
  assert.equal(await topUps.apply({ kind: "dispute-restored", disputeId: "dsp_late", paymentId }), "already");
  assert.equal(await topUps.apply({ kind: "dispute-taken", disputeId: "dsp_late", paymentId }), "duplicate");
  assert.equal(balance(), 25_000_000);
});
