import { hasSkills, type Account } from "@rendr/core/account";

import { param, safeNext } from "./next-path.ts";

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
 * heard of rendr, then choose a plan or buy the skills once. The paywall asks of every account without rendr's skills
 * (core's hasSkills): one with neither the skills bought nor a plan that stands (none, or one that ended: planOptions'
 * `canChoose`), except one with a prepaid balance from before plans, which already paid rendr. A plan whose payment is
 * still settling, on hold or cancelled but paid through its month goes to the dashboard, which says so.
 */
export function onboardingStep(
  account: Pick<Account, "heardFrom" | "subscription" | "balanceMicros" | "ownsSkills"> | undefined,
  now = Date.now(),
): OnboardingStep | undefined {
  if (!account?.heardFrom) return "source";
  if (!hasSkills(account, now)) return "plan";
  return undefined;
}

type Query = Record<string, string | string[] | undefined>;

/**
 * What an address into onboarding carries from step to step: where the person was going (`next`, a path on this site,
 * such as the sign-in they were approving) and, for the paywall, how a checkout started from Billing went (a plan's,
 * `subscription`, or the skills', `skills`), so the paywall waits for that payment rather than asking them to choose
 * again.
 */
const CARRIED: Record<OnboardingStep, readonly string[]> = {
  source: ["next"],
  plan: ["next", "subscription", "skills", "status"],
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

/**
 * Where a checkout goes once it's paid, kept in a cookie as well as in the checkout's address: a checkout started in the
 * last 15 minutes is handed out again (`save_subscription_checkout`, `save_skills_checkout`) with the address it was
 * started with, which may name an older destination, or another page's (Billing's or the paywall's). The paywall, where
 * every checkout returns (`checkoutReturn`), prefers this, the latest one chosen.
 */
export const CHECKOUT_NEXT = { name: "rendr-checkout-next", path: ONBOARDING.plan, maxAge: 60 * 60 } as const;

/**
 * The address a checkout returns to, whether started on the paywall or in Billing: the paywall, which waits for the
 * payment's webhook (a plan's, `subscription`, or the skills', `skills`), then goes on to CHECKOUT_NEXT, else `next`.
 */
export function checkoutReturn(kind: "subscription" | "skills", next: string | undefined): string {
  return onboardingPath("plan", { next, [kind]: "pending" });
}
