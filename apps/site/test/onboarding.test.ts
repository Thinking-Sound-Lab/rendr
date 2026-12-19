import assert from "node:assert/strict";
import { test } from "node:test";
import { HEARD_FROM, type Account, type Subscription } from "@rendr/core/account";
import { onboardingPath, onboardingStep, tabWaitsForOnboarding } from "../lib/onboarding.ts";

const NOW = 100;
const sub: Subscription = {
  subscriptionId: "sub", customerId: "customer", plan: "pro",
  status: "active", cancelling: false, credits: 1200, until: 200,
};
const answered: Account = { userId: "mia", email: "mia@example.com", balanceMicros: 0, heardFrom: "youtube" };

test("a new account says where it heard of rendr first, then subscribes, then reaches the dashboard", () => {
  assert.equal(onboardingStep(undefined, NOW), "source");
  assert.equal(onboardingStep({ ...answered, heardFrom: undefined }, NOW), "source");
  assert.equal(onboardingStep(answered, NOW), "plan");
  assert.equal(onboardingStep({ ...answered, subscription: sub }, NOW), undefined);
  assert.deepEqual([onboardingPath("source"), onboardingPath("plan"), onboardingPath(undefined)], ["/welcome", "/welcome/plan", "/dashboard"]);
});

test("the question offers the five places and Other", () => {
  assert.deepEqual(Object.values(HEARD_FROM), ["Instagram", "TikTok", "YouTube", "X", "Google search", "Other"]);
  assert.equal(onboardingStep({ ...answered, heardFrom: "other" }, NOW), "plan");
});

test("the question comes before anything else, even for an account that already pays", () => {
  assert.equal(onboardingStep({ ...answered, heardFrom: undefined, subscription: sub, balanceMicros: 25_000_000 }, NOW), "source");
});

test("an account with a prepaid balance from before plans isn't asked to subscribe", () => {
  assert.equal(onboardingStep({ ...answered, balanceMicros: 1 }, NOW), undefined);
  assert.equal(onboardingStep({ ...answered, balanceMicros: -5_000_000 }, NOW), "plan");
});

test("a plan still settling or paid through its month reaches the dashboard; one that ended asks again", () => {
  for (const status of ["on_hold", "pending", "failed"]) {
    assert.equal(onboardingStep({ ...answered, subscription: { ...sub, status } }, NOW), undefined, status);
  }
  const cancelled = { ...sub, status: "cancelled", cancelling: true };
  assert.equal(onboardingStep({ ...answered, subscription: cancelled }, NOW), undefined);
  assert.equal(onboardingStep({ ...answered, subscription: cancelled }, 200), "plan");
});

test("a checkout started from Billing keeps its outcome when the paywall is shown instead of Billing", () => {
  const back = { tab: "billing", subscription: "pending", status: "succeeded", subscription_id: "sub" };
  assert.equal(onboardingPath("plan", back), "/welcome/plan?subscription=pending&status=succeeded");
  assert.equal(onboardingPath("plan", { subscription: ["busy", "error"] }), "/welcome/plan?subscription=busy");
  assert.equal(onboardingPath("plan", { tab: "home" }), "/welcome/plan");
  assert.equal(onboardingPath("source", back), "/welcome");
  assert.equal(onboardingPath(undefined, back), "/dashboard");
});

test("Devices doesn't wait for onboarding, so a lost device can be revoked without a plan", () => {
  assert.equal(tabWaitsForOnboarding("devices"), false);
  for (const tab of ["home", "billing"]) assert.equal(tabWaitsForOnboarding(tab), true, tab);
});
