import { formatPrice, GPU_CREDITS, PLAN_IDS, PLANS, PRICES, type Currency, type Subscription } from "@rendr/core/account";
import { MACHINES } from "@rendr/core/catalog";
import { manageSubscription } from "../app/(account)/dashboard/actions";
import { planOptions } from "../lib/plan-options.ts";
import "./plans.css";

/**
 * Each GPU's rate, cheapest first, like "L4 60, A10G 75, …". The cards say only how many GPUs a plan runs at once; the
 * rates are in the note on how credits are counted, so the home page still shows every GPU's price (the Terms say so).
 */
const RATES = Object.values(MACHINES)
  .sort((a, b) => GPU_CREDITS[a.instanceType] - GPU_CREDITS[b.instanceType])
  .map(machine => `${machine.gpu} ${GPU_CREDITS[machine.instanceType]}`)
  .join(", ");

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
      <div className="plan-grid">
        {PLAN_IDS.map(id => {
          const plan = { ...PLANS[id], ...price(id) };
          const selected = active?.plan === id;
          return (
            <article key={id} id={`plan-${id}`} className="plan-card" data-featured={active ? selected : id === "pro"}>
              <div className="plan-heading"><h3>{plan.name}</h3>{selected && <span>Current plan</span>}</div>
              <p className="plan-price"><strong>{money(plan.amount)}</strong> / month</p>
              <p><b>{plan.credits.toLocaleString("en-US")} credits</b> per month</p>
              <p>About {plan.credits / 100} finished Shorts per month</p>
              <p>{plan.gpus === 1 ? "1 GPU at a time" : `Up to ${plan.gpus} GPUs at once`}</p>
              {!billing ? <a className="btn btn-ink" href={`/dashboard?tab=billing#plan-${id}`}>Start with {plan.name}</a> :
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
      </div>
      <div className="plan-details">
        <p>Estimates assume 100 credits per 30-second Short on an L4 with audio. Extra takes and complex scenes use more.</p>
        <p>{currency === "INR" ? "Rupees before GST, for customers in India." : "USD before tax."} Plans renew monthly. Unused credits expire. No top-ups or automatic overages. Cancel in Billing.</p>
        <details>
          <summary>How Rendr counts credits</summary>
          <p>GPU time includes startup and idle time, at {RATES} credits an hour. Narration costs 5 credits per 600 characters, effects 1 per 5 seconds and music 6 per 30 seconds. Each clip rounds up. Reusing a cached clip is free.</p>
        </details>
      </div>
    </>
  );
}
