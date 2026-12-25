import { formatPrice, PLAN_IDS, PLANS, PRICES, type Currency, type Subscription } from "@rendr/core/account";

import { manageSubscription } from "../app/(account)/dashboard/actions.ts";
import { PAGES } from "../lib/pages.ts";
import { planOptions } from "../lib/plan-options.ts";
import { SKILL_PRICE } from "../lib/skill-price.ts";
import { PlanGives, SkillGives } from "./plan-gives";
import { BuyButton, GPU_RATES } from "./prices";
import "./plans.css";

/** Each GPU's rate, cheapest first, like "L4 60, A10G 75, …". The cards say only how many GPUs a plan runs at once. */
const RATES = GPU_RATES.map(({ machine, credits }) => `${machine.gpu} ${credits}`).join(", ");

/** The monthly plans, for the pricing page and Billing. The pricing page has the 3D animation skill, sold once, beside them. */
export function Plans({ billing = false, current, currency: visitor = "USD" }: {
  billing?: boolean;
  current?: Subscription;
  /** The prices to show for a new plan. Dodo charges by billing address; a plan keeps its currency, upgrades included. */
  currency?: Currency;
}) {
  const { current: active, canChoose, upgrades } = planOptions(current);
  // A subscription that rules out a new checkout (active, cancelled or on hold) keeps its own currency.
  const currency = current && !canChoose ? current.currency ?? "USD" : visitor;
  const price = (id: keyof typeof PLANS) => PRICES[currency][id];
  const money = (amount: number) => formatPrice(amount, currency);
  return (
    <>
      <div className="plan-grid" data-skill={!billing}>
        {PLAN_IDS.map(id => {
          const plan = { ...PLANS[id], ...price(id) };
          const selected = active?.plan === id;
          return (
            <article key={id} id={`plan-${id}`} className="plan-card" data-featured={active ? selected : id === "pro"}>
              <div className="plan-heading"><h3>{plan.name}</h3>{selected && <span>Current plan</span>}</div>
              <p className="plan-price"><strong>{money(plan.amount)}</strong> / month</p>
              <PlanGives id={id} currency={currency} />
              {!billing ? <BuyButton item={id} /> :
                (canChoose || upgrades.includes(id)) && (
                <form action={manageSubscription}>
                  <input type="hidden" name="plan" value={id} />
                  {active && <>
                    <input type="hidden" name="from" value={active.plan} />
                    <label><input type="checkbox" name="confirm" value="upgrade" required /> Pay {money(plan.amount - price(active.plan).amount)} now plus applicable tax for {plan.credits - price(active.plan).credits} extra credits. Renews at {money(plan.amount)}/month. Your renewal date may move to one month from today.</label>
                  </>}
                  <button className="btn btn-ink" type="submit">{active ? "Upgrade to" : "Choose"} {plan.name}</button>
                </form>
              )}
            </article>
          );
        })}
        {!billing && (
          <article id="plan-skill" className="plan-card">
            <div className="plan-heading"><h3>{PAGES.skill.name}</h3></div>
            <p className="plan-price"><strong>{SKILL_PRICE}</strong> once</p>
            <SkillGives />
            <BuyButton item="skill" />
          </article>
        )}
      </div>
      <div className="plan-details">
        <p>{currency === "INR" ? "Rupees before GST, for customers in India." : "USD before tax."} Plans renew monthly. Unused credits expire. No top-ups or automatic overages. Cancel in Billing.{!billing && ` The skill is ${SKILL_PRICE} in US dollars before tax, paid once. Every plan includes both skills.`}</p>
        <details>
          <summary>How Rendr counts credits</summary>
          <p>GPU time includes startup and idle time, at {RATES} credits an hour. Narration costs 5 credits per 600 characters, effects 1 per 5 seconds and music 6 per 30 seconds. Each clip rounds up. Reusing a cached clip is free.</p>
        </details>
      </div>
    </>
  );
}
