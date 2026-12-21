import assert from "node:assert/strict";
import { test } from "node:test";
import { HEARD_FROM, type Account, type Subscription } from "@rendr/core/account";
import { checkoutReturn, endsAtSignIn, onboardingPath, onboardingStep } from "../lib/onboarding.ts";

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

test("the skills bought once pass the paywall, with no plan, and outlast one that ended", () => {
  assert.equal(onboardingStep({ ...answered, ownsSkills: true }, NOW), undefined);
  const ended = { ...sub, status: "cancelled", cancelling: true };
  assert.equal(onboardingStep({ ...answered, ownsSkills: true, subscription: ended }, 200), undefined);
  assert.equal(onboardingStep({ ...answered, ownsSkills: false, subscription: ended }, 200), "plan");
});

test("a skills checkout's outcome is carried to the paywall too", () => {
  assert.equal(onboardingPath("plan", { skills: "pending", status: "succeeded" }), "/welcome/plan?skills=pending&status=succeeded");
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

test("every checkout returns through the paywall, which goes on to the destination chosen last", () => {
  // Billing's and the paywall's checkouts may be handed out again for each other: both wait on the paywall, then go on.
  const billing = "/dashboard?tab=billing&skills=pending";
  const back = checkoutReturn("skills", billing);
  assert.equal(back, "/welcome/plan?next=%2Fdashboard%3Ftab%3Dbilling%26skills%3Dpending&skills=pending");
  const query = Object.fromEntries(new URL(back, "https://rendr.example").searchParams);
  assert.equal(onboardingPath(undefined, query), billing, "paid, with no later choice remembered: back to Billing");
  assert.equal(onboardingPath("plan", query), back, "not paid yet: the paywall waits for the skills' payment");
  assert.equal(checkoutReturn("subscription", "/device?code=BCDF-GHJK"), "/welcome/plan?next=%2Fdevice%3Fcode%3DBCDF-GHJK&subscription=pending");
  assert.equal(checkoutReturn("skills", undefined), "/welcome/plan?skills=pending");
});

test("the onboarding pages mention a sign-in only when one waits at the end", () => {
  for (const next of ["/device", "/device?code=BCDF-GHJK", "/oauth/authorize?client_id=agent"]) assert.equal(endsAtSignIn(next), true, next);
  for (const next of [undefined, "/dashboard", "/devices", "/oauth/token"]) assert.equal(endsAtSignIn(next), false, String(next));
});
