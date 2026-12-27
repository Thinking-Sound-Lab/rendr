/* What the 3D animation skill costs (lib/skill.ts sells it). On its own because the header, which runs in the browser,
 * reads lib/pages.ts, and the page's title and menu line name the price. */

/** Before tax, the same everywhere. The Dodo product's price is what's charged: change both together. */
export const SKILL_CENTS = 1_500;
export const SKILL_PRICE = `$${SKILL_CENTS / 100}`;

/**
 * The Christmas offer: the sidebar's tag, the home page's popup and /pricing's banner (components/app/offer.tsx), which stop
 * showing by themselves once December 31 is over everywhere. They say the price goes up then, so it must: raise SKILL_CENTS and
 * Dodo's price to REGULAR_CENTS on January 1, and take the offer out.
 */
const REGULAR_CENTS = 3_000;
export const SKILL_OFFER = {
  regular: `$${REGULAR_CENTS / 100}`,
  percentOff: Math.round(100 - (SKILL_CENTS / REGULAR_CENTS) * 100),
  lastDay: "December 31",
  ends: Date.parse("2027-01-01T12:00:00Z"),
} as const;
