import type { Account } from "@rendr/core/account";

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

/** Where the person goes next: the page of the step they're still to take, or the dashboard. */
export function onboardingPath(step: OnboardingStep | undefined): string {
  return step ? ONBOARDING[step] : "/dashboard";
}
