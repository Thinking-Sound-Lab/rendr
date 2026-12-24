import type { Account } from "@rendr/core/account";

import { param, safeNext } from "./next-path.ts";
import { planOptions } from "./plan-options.ts";

/**
 * What a signed-in person does before the dashboard, in order, and the page that asks it. Signing a device in or out
 * waits for it too: approving on `/device` or `/oauth/authorize` (denying never waits), and the dashboard's Devices.
 */
export const ONBOARDING = {
  source: "/welcome",
  plan: "/welcome/plan",
} as const;

export type OnboardingStep = keyof typeof ONBOARDING;

/**
 * The step a signed-in person is still to take, or undefined once they may use the dashboard: first say where they
 * heard of rendr, then subscribe. The plan is asked of every account that could start a checkout (none, or one that
 * ended: planOptions' `canChoose`), except one with a prepaid balance from before plans, which already pays for its GPU
 * time. A plan whose payment is still settling, on hold or cancelled but paid through its month goes to the dashboard,
 * which says so.
 */
export function onboardingStep(
  account: Pick<Account, "heardFrom" | "subscription" | "balanceMicros"> | undefined,
  now = Date.now(),
): OnboardingStep | undefined {
  if (!account?.heardFrom) return "source";
  if (planOptions(account.subscription, now).canChoose && account.balanceMicros <= 0) return "plan";
  return undefined;
}

/** Where buying the 3D animation skill starts: the paywall, where it's sold beside the plans, with the skill picked out. */
export const BUY_SKILL = `${ONBOARDING.plan}?buy=skill`;

/**
 * Whether the paywall's checkouts, a plan's and the skill's, are open to an account: it has said where it heard of rendr
 * and has no plan, which would already include the skill. That's everyone the paywall stops, and also an account with a
 * prepaid balance, which it doesn't.
 */
export function canCheckOut(account: Pick<Account, "heardFrom" | "subscription"> | undefined, now = Date.now()): boolean {
  return Boolean(account?.heardFrom) && planOptions(account?.subscription, now).canChoose;
}

type Query = Record<string, string | string[] | undefined>;

/**
 * What an address into onboarding carries from step to step: where the person was going (`next`, a path on this site,
 * such as the sign-in they were approving), that they came to buy the skill (`buy`) and, for the paywall, how a checkout
 * started from Billing went, so the paywall waits for that payment rather than asking them to choose again.
 */
const CARRIED: Record<OnboardingStep, readonly string[]> = {
  source: ["next", "buy"],
  plan: ["next", "buy", "subscription", "status"],
};

/** Where the person goes next: the page of the step they're still to take, or, once there's none, `next` or the dashboard. */
export function onboardingPath(step: OnboardingStep | undefined, query: Query = {}): string {
  if (!step) return safeNext(param(query.next));
  const carried = new URLSearchParams();
  for (const key of CARRIED[step]) {
    const value = param(query[key]);
    if (value) carried.set(key, value);
  }
  return carried.size ? `${ONBOARDING[step]}?${carried}` : ONBOARDING[step];
}

/**
 * Where an account goes from one of onboarding's pages. One that came to buy the skill sees the paywall even when a prepaid
 * balance lets it skip it, since that's where the skill is sold.
 */
export function onboardingNext(account: Parameters<typeof onboardingStep>[0], query: Query = {}, now = Date.now()): string {
  const step = onboardingStep(account, now);
  const toBuy = !step && param(query.buy) === "skill" && canCheckOut(account, now);
  return onboardingPath(toBuy ? "plan" : step, query);
}

/** Whether onboarding ends at a sign-in waiting for approval (the rendr command's or an agent's), which its pages mention. */
export function endsAtSignIn(next: string | undefined): boolean {
  return /^\/(device|oauth\/authorize)([?#]|$)/.test(next ?? "");
}

/**
 * Where a checkout chosen on the paywall goes once it's paid, kept in a cookie as well as in the checkout's address: a
 * checkout started in the last 15 minutes is handed out again (`save_subscription_checkout`) with the address it was
 * started with, which may name an older destination. The paywall prefers this, the latest one chosen.
 */
export const CHECKOUT_NEXT = { name: "rendr-checkout-next", path: ONBOARDING.plan, maxAge: 60 * 60 } as const;
