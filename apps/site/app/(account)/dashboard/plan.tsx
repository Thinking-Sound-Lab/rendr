import { PRICES, type Subscription } from "@rendr/core/account";

import css from "./dashboard.module.css";

/** The credits a plan gives each month, in the currency it's paid in. */
export function monthly({ plan, currency = "USD" }: Subscription): number {
  return PRICES[currency][plan].credits;
}

/** Credits without their fraction, never rounded up to more than there are. */
export function whole(credits: number): string {
  return Math.floor(credits).toLocaleString("en-US");
}

export function CreditsBar({ subscription }: { subscription: Subscription }) {
  return <progress className={css.credits} aria-label="Credits left" value={subscription.credits} max={monthly(subscription)} />;
}
