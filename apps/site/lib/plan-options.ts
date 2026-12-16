import { PLAN_IDS, PLANS, type Subscription } from "@rendr/core/account";

/** Keep the dashboard shortcuts and the actions on each plan card in sync. */
export function planOptions(sub: Subscription | undefined, selling: boolean, now = Date.now()) {
  const ended = sub && sub.until <= now;
  const current = sub && !ended && (sub.status === "active" || sub.status === "cancelled") ? sub : undefined;
  // A renewal awaiting confirmation still owns the subscription. Don't offer a second checkout.
  const canChoose = selling && (!sub || (ended && ["cancelled", "expired", "failed"].includes(sub.status)));
  const upgrades = selling && current?.status === "active" && !current.cancelling
    ? PLAN_IDS.filter(id => PLANS[id].usd > PLANS[current.plan].usd)
    : [];
  return { current, canChoose, upgrades };
}
