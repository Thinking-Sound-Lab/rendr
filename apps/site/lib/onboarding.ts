import type { Account } from "@rendr/core/account";

import { param } from "./next-path.ts";
import { planOptions } from "./plan-options.ts";

/** What a signed-in person does before the dashboard, in order, and the page that asks it. */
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

/** How a checkout started from Billing went, as Billing's address says: the paywall shows the same, if it's shown instead. */
const CHECKOUT_OUTCOME = ["subscription", "status"] as const;

/**
 * Where the person goes next: the page of the step they're still to take, or the dashboard. Sent to the paywall from
 * an address that says how a checkout went (`query`), they keep that, so the paywall waits for the payment rather than
 * asking them to choose again.
 */
export function onboardingPath(step: OnboardingStep | undefined, query: Record<string, string | string[] | undefined> = {}): string {
  if (!step) return "/dashboard";
  const carried = new URLSearchParams();
  if (step === "plan") {
    for (const key of CHECKOUT_OUTCOME) {
      const value = param(query[key]);
      if (value) carried.set(key, value);
    }
  }
  return carried.size ? `${ONBOARDING[step]}?${carried}` : ONBOARDING[step];
}

/**
 * Whether a dashboard tab waits for onboarding. Devices doesn't: a device can be approved before onboarding (`/device`
 * doesn't wait for it), and one that's lost must be revocable without first choosing a plan.
 */
export function tabWaitsForOnboarding(tab: string): boolean {
  return tab !== "devices";
}
