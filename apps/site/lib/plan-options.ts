import { PLAN_IDS, PLANS, type Subscription } from "@rendr/core/account";

/** What an account may do about plans, the same for the dashboard's links, the actions on Billing's cards and onboarding. */
export function planOptions(sub: Subscription | undefined, now = Date.now()) {
  const ended = sub && sub.until <= now;
  const current = sub && !ended && (sub.status === "active" || sub.status === "cancelled") ? sub : undefined;
  // A renewal awaiting confirmation still owns the subscription. Don't offer a second checkout.
  const canChoose = !sub || Boolean(ended && ["cancelled", "expired", "failed"].includes(sub.status));
  const upgrades = current?.status === "active" && !current.cancelling
    ? PLAN_IDS.filter(id => PLANS[id].usd > PLANS[current.plan].usd)
    : [];
  return { current, canChoose, upgrades };
}
