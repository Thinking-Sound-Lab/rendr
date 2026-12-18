/*
 * Gives each plan's Dodo product its price for India, from PRICES (packages/core/src/account/subscriptions.ts): pricing
 * mode by_country, and one localized price, India in rupees. Dodo then charges it to a checkout billed to India. Without
 * --yes it only reads and says what it would change. Uses the site's Dodo settings (apps/site/.env.local):
 *
 *   pnpm --filter @rendr/site dodo:india          # what it would change
 *   pnpm --filter @rendr/site dodo:india --yes    # change it, then set RENDR_RUPEES=on
 */
import { formatPrice, PLAN_IDS, PRICES } from "@rendr/core/account";
import { client } from "../lib/dodo.ts";
import { products } from "../lib/subscriptions.ts";

const apply = process.argv.includes("--yes");
const dodo = client();
const ids = products();
let ready = true;

for (const plan of PLAN_IDS) {
  const id = ids[plan];
  const rupees = PRICES.INR[plan].amount;
  const product = await dodo.products.retrieve(id);
  const base = product.price;
  if (base.type !== "recurring_price" || base.currency !== "USD" || base.price !== PRICES.USD[plan].amount) {
    console.error(`${plan} (${id}): its base price isn't the monthly ${formatPrice(PRICES.USD[plan].amount)}. Fix it in Dodo first.`);
    ready = false;
    continue;
  }
  const changes: string[] = [];
  if (product.pricing_mode !== "by_country") {
    changes.push("price by country");
    if (apply) await dodo.products.update(id, { pricing_mode: "by_country" });
  }
  const rules = product.pricing_mode === "by_country" ? (await dodo.products.localizedPrices.list(id)).items : [];
  const india = rules.find(rule => rule.country_code === "IN");
  if (india?.currency === "INR" && india.amount === rupees) {
    // Already right.
  } else if (india?.currency === "INR") {
    changes.push(`India ${formatPrice(india.amount, "INR")} → ${formatPrice(rupees, "INR")}`);
    if (apply) await dodo.products.localizedPrices.update(india.id, { product_id: id, amount: rupees });
  } else {
    // A rule's currency can't change: replace one in another currency.
    if (india) changes.push(`archive India's ${india.currency} price`);
    changes.push(`India ${formatPrice(rupees, "INR")}`);
    if (apply) {
      if (india) await dodo.products.localizedPrices.archive(india.id, { product_id: id });
      await dodo.products.localizedPrices.create(id, { amount: rupees, currency: "INR", country_code: "IN" });
    }
  }
  const others = rules.filter(rule => rule.country_code !== "IN").map(rule => `${rule.country_code} ${rule.currency}`);
  if (others.length) {
    console.error(`${plan} (${id}): archive its localized prices for ${others.join(", ")} in Dodo. rendr credits only dollars and India's rupees.`);
    ready = false;
  }
  if (changes.length || !others.length) console.log(`${plan} (${id}): ${changes.length ? `${apply ? "changed" : "would change"}: ${changes.join("; ")}` : "ready"}`);
  if (changes.length && !apply) ready = false;
}

if (!ready) process.exitCode = 1;
else console.log(apply ? "Done. Set RENDR_RUPEES=on on Vercel to sell rupee plans in India." : "All three products are ready.");
