/* What the five skills cost together, once (lib/skill.ts sells them). On its own because the header, which runs in the browser,
 * reads lib/pages.ts, and a page's title names the price. */

/** Before tax, the same everywhere. The Dodo product's price is what's charged: change both together. */
export const SKILL_CENTS = 1_500;
export const SKILL_PRICE = `$${SKILL_CENTS / 100}`;
