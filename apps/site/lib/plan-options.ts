import { PLAN_IDS, PLANS, PRICES, type Currency, type Plan, type Subscription } from "@rendr/core/account";

/** What a plan gives, line by line: the same list wherever the site shows the plans, the paywall included. */
export function planPoints(id: Plan, currency: Currency): string[] {
  const { credits } = PRICES[currency][id];
  const { gpus } = PLANS[id];
  return [
    `About ${credits / 100} finished Shorts`,
    `${credits.toLocaleString("en-US")} credits a month`,
    gpus === 1 ? "1 GPU at a time" : `Up to ${gpus} GPUs at once`,
    "AI voiceover, scripts & captions",
  ];
}

/** Keep the dashboard shortcuts and the actions on each plan card in sync. */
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
