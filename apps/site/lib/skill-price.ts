/* What the five skills cost together, once (lib/skill.ts sells them). On its own because the header, which runs in the browser,
 * reads lib/pages.ts, and a page's title names the price. */

/** Before tax, the same everywhere. The Dodo product's price is what's charged: change both together. */
export const SKILL_CENTS = 1_500;
export const SKILL_PRICE = `$${SKILL_CENTS / 100}`;

/**
 * The New Year offer: the bar over the public pages' header (components/app/offer.tsx), which stops showing by itself once
 * December 31 is over everywhere. It says the price goes up then, so it must: raise SKILL_CENTS and Dodo's price to
 * REGULAR_CENTS on January 1, and take the offer out.
 */
const REGULAR_CENTS = 3_000;
export const SKILL_OFFER = {
  regular: `$${REGULAR_CENTS / 100}`,
  percentOff: Math.round(100 - (SKILL_CENTS / REGULAR_CENTS) * 100),
  lastDay: "December 31",
  ends: Date.parse("2027-01-01T12:00:00Z"),
} as const;
