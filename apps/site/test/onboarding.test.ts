import assert from "node:assert/strict";
import { test } from "node:test";
import { HEARD_FROM, type Account, type Subscription } from "@rendr/core/account";
import { canCheckOut, endsAtSignIn, onboardingNext, onboardingPath, onboardingStep } from "../lib/onboarding.ts";
import { BUY_SKILL } from "../lib/skill-links.ts";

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

test("a sign-in waiting for approval is where onboarding ends, carried through both steps", () => {
  const next = "/device?code=BCDF-GHJK";
  assert.equal(onboardingPath("source", { next }), "/welcome?next=%2Fdevice%3Fcode%3DBCDF-GHJK");
  assert.equal(onboardingPath("plan", { next, subscription: "pending" }), "/welcome/plan?next=%2Fdevice%3Fcode%3DBCDF-GHJK&subscription=pending");
  assert.equal(onboardingPath(undefined, { next }), next);
  assert.equal(onboardingPath(undefined, { next: "https://evil.example/device" }), "/dashboard");
  assert.equal(onboardingPath(undefined, { next: "//evil.example" }), "/dashboard");
  assert.equal(onboardingPath("source", { subscription: "pending" }), "/welcome");
});

test("the onboarding pages mention a sign-in only when one waits at the end", () => {
  for (const next of ["/device", "/device?code=BCDF-GHJK", "/oauth/authorize?client_id=agent"]) assert.equal(endsAtSignIn(next), true, next);
  for (const next of [undefined, "/dashboard", "/devices", "/oauth/token"]) assert.equal(endsAtSignIn(next), false, String(next));
});

test("buying the skill leads through the same steps, and is offered to anyone who could choose a plan", () => {
  assert.equal(BUY_SKILL, "/welcome/plan?buy=skill");
  assert.equal(onboardingPath("source", { buy: "skill" }), "/welcome?buy=skill");
  assert.equal(onboardingPath("plan", { buy: "skill" }), BUY_SKILL);
  assert.equal(canCheckOut(undefined, NOW), false);
  assert.equal(canCheckOut({ ...answered, heardFrom: undefined }, NOW), false);
  assert.equal(canCheckOut(answered, NOW), true);
  const prepaid: Account = { ...answered, balanceMicros: 25_000_000 };
  assert.deepEqual([onboardingStep(prepaid, NOW), canCheckOut(prepaid, NOW)], [undefined, true]);
  assert.equal(canCheckOut({ ...answered, subscription: sub }, NOW), false);
  assert.equal(canCheckOut({ ...answered, subscription: { ...sub, status: "expired" } }, 200), true);
});

test("someone with a prepaid balance who came to buy the skill reaches the paywall from the question, not the dashboard", () => {
  const prepaid: Account = { ...answered, balanceMicros: 25_000_000 };
  const buy = { buy: "skill" };
  assert.equal(onboardingNext({ ...prepaid, heardFrom: undefined }, buy, NOW), "/welcome?buy=skill");
  assert.equal(onboardingNext(prepaid, buy, NOW), BUY_SKILL);
  assert.equal(onboardingNext(prepaid, {}, NOW), "/dashboard");
  assert.equal(onboardingNext(answered, buy, NOW), BUY_SKILL);
  assert.equal(onboardingNext({ ...prepaid, subscription: sub }, buy, NOW), "/dashboard");
});
