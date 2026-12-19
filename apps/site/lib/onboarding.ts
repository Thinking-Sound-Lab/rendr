import type { Account } from "@rendr/core/account";

import { param, safeNext } from "./next-path.ts";
import { planOptions } from "./plan-options.ts";

/**
 * What a signed-in person does before the dashboard, in order, and the page that asks it. Signing a device in or out
 * waits for it too: `/device`, `/oauth/authorize` and the dashboard's Devices.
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

type Query = Record<string, string | string[] | undefined>;

/**
 * What an address into onboarding carries from step to step: where the person was going (`next`, a path on this site,
 * such as the sign-in they were approving) and, for the paywall, how a checkout started from Billing went, so the
 * paywall waits for that payment rather than asking them to choose again.
 */
const CARRIED: Record<OnboardingStep, readonly string[]> = {
  source: ["next"],
  plan: ["next", "subscription", "status"],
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

/** Whether onboarding ends at a sign-in waiting for approval (the rendr command's or an agent's), which its pages mention. */
export function endsAtSignIn(next: string | undefined): boolean {
  return /^\/(device|oauth\/authorize)([?#]|$)/.test(next ?? "");
}
