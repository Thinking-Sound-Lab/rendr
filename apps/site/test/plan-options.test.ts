import assert from "node:assert/strict";
import { test } from "node:test";
import type { Subscription } from "@rendr/core/account";
import { planOptions, planPoints } from "../lib/plan-options.ts";

const sub: Subscription = {
  subscriptionId: "sub", customerId: "customer", plan: "creator",
  status: "active", cancelling: false, credits: 0, until: 200,
};

test("each plan lists its Shorts, credits, GPUs, then voiceover, scripts and captions", () => {
  const audio = "AI voiceover, scripts & captions";
  assert.deepEqual(planPoints("creator", "USD"), ["About 4 finished Shorts", "400 credits a month", "1 GPU at a time", audio]);
  assert.deepEqual(planPoints("studio", "USD"), ["About 30 finished Shorts", "3,000 credits a month", "Up to 4 GPUs at once", audio]);
});

test("a new account can choose a plan even without a prepaid balance", () => {
  assert.deepEqual(planOptions(undefined, 100), { current: undefined, canChoose: true, upgrades: [] });
});

test("active subscriptions highlight their own tier and offer only higher tiers, even with no credits left", () => {
  for (const [plan, targets] of [["creator", ["pro", "studio"]], ["pro", ["studio"]], ["studio", []]] as const) {
    const account = { ...sub, plan };
    assert.deepEqual(planOptions(account, 100), { current: account, canChoose: false, upgrades: targets });
  }
});

test("an ending plan stays current without offering upgrades", () => {
  const ending = { ...sub, cancelling: true };
  assert.deepEqual(planOptions(ending, 100), { current: ending, canChoose: false, upgrades: [] });
});

test("a cancelled plan stays visible through its paid period without upgrades or a second checkout", () => {
  const cancelled = { ...sub, status: "cancelled", credits: 25 } as const;
  assert.deepEqual(planOptions(cancelled, 199), { current: cancelled, canChoose: false, upgrades: [] });
  assert.deepEqual(planOptions(cancelled, 200), { current: undefined, canChoose: true, upgrades: [] });
});

test("only a confirmed end releases a subscription for another checkout", () => {
  const unavailable = { current: undefined, canChoose: false, upgrades: [] };
  assert.deepEqual(planOptions(sub, 200), unavailable);
  assert.deepEqual(planOptions({ ...sub, status: "on_hold" }, 100), unavailable);
  assert.deepEqual(planOptions({ ...sub, status: "cancelled" }, 200), { ...unavailable, canChoose: true });
});
