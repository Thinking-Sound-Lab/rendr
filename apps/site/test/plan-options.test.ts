import assert from "node:assert/strict";
import { test } from "node:test";
import type { Subscription } from "@rendr/core/account";
import { planOptions } from "../lib/plan-options.ts";

const sub: Subscription = {
  subscriptionId: "sub", customerId: "customer", plan: "creator",
  status: "active", cancelling: false, credits: 0, until: 200,
};

test("a new account can choose a plan even without a prepaid balance", () => {
  assert.deepEqual(planOptions(undefined, true, 100), { current: undefined, canChoose: true, upgrades: [] });
  assert.equal(planOptions(undefined, false, 100).canChoose, false);
});

test("active subscriptions highlight their own tier and offer only higher tiers, even with no credits left", () => {
  for (const [plan, targets] of [["creator", ["pro", "studio"]], ["pro", ["studio"]], ["studio", []]] as const) {
    const account = { ...sub, plan };
    assert.deepEqual(planOptions(account, true, 100), { current: account, canChoose: false, upgrades: targets });
  }
});

test("ending plans and disabled sales keep the current plan without offering upgrades", () => {
  for (const [account, selling] of [[{ ...sub, cancelling: true }, true], [sub, false]] as const) {
    assert.deepEqual(planOptions(account, selling, 100), { current: account, canChoose: false, upgrades: [] });
  }
});

test("a cancelled plan stays visible through its paid period without upgrades or a second checkout", () => {
  const cancelled = { ...sub, status: "cancelled", credits: 25 } as const;
  assert.deepEqual(planOptions(cancelled, true, 199), { current: cancelled, canChoose: false, upgrades: [] });
  assert.deepEqual(planOptions(cancelled, true, 200), { current: undefined, canChoose: true, upgrades: [] });
});

test("only a confirmed end releases a subscription for another checkout", () => {
  const unavailable = { current: undefined, canChoose: false, upgrades: [] };
  assert.deepEqual(planOptions(sub, true, 200), unavailable);
  assert.deepEqual(planOptions({ ...sub, status: "on_hold" }, true, 100), unavailable);
  assert.deepEqual(planOptions({ ...sub, status: "cancelled" }, true, 200), { ...unavailable, canChoose: true });
});
