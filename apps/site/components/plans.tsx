import { formatPrice, PLAN_IDS, PLANS, PRICES, SKILLS, type Currency, type Subscription } from "@rendr/core/account";
import type { ReactNode } from "react";

import { manageSubscription } from "../app/(account)/dashboard/actions.ts";
import { planOptions } from "../lib/plan-options.ts";
import { GPU_RATES } from "./prices";
import "./plans.css";

/** Each GPU's rate, cheapest first, like "L4 60, A10G 75, …". The cards say only how many GPUs a plan runs at once. */
const RATES = GPU_RATES.map(({ machine, credits }) => `${machine.gpu} ${credits}`).join(", ");

/** The line drawings beside what a plan gives. */
const ICONS = {
  credits: <><circle cx="12" cy="12" r="8.5" /><path d="M14.8 9.6c-.6-1-1.6-1.5-2.8-1.5-2 0-3.3 1.6-3.3 3.9s1.3 3.9 3.3 3.9c1.2 0 2.2-.5 2.8-1.5" /></>,
  shorts: <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="m10.5 9.5 4 2.5-4 2.5z" /></>,
  gpus: <><rect x="3.5" y="7" width="17" height="10" rx="1.5" /><circle cx="9" cy="12" r="2.4" /><circle cx="15" cy="12" r="2.4" /></>,
  skills: <><path d="M5 4.5h9.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h9.5" /></>,
};

function Gives({ icon, children }: { icon: keyof typeof ICONS; children: ReactNode }) {
  return (
    <li>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{ICONS[icon]}</svg>
      <span>{children}</span>
    </li>
  );
}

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
              <ul className="plan-gives">
                <Gives icon="credits"><b>{plan.credits.toLocaleString("en-US")} credits</b> per month</Gives>
                <Gives icon="shorts">About {plan.credits / 100} finished Shorts per month</Gives>
                <Gives icon="gpus">{plan.gpus === 1 ? "1 GPU at a time" : `Up to ${plan.gpus} GPUs at once`}</Gives>
                <Gives icon="skills">All of Rendr&apos;s skills</Gives>
              </ul>
              {!billing ? <a className={id === "pro" ? "btn btn-ink" : "btn"} href={`/dashboard?tab=billing#plan-${id}`}>Start with {plan.name}</a> :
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
        <p>{currency === "INR" ? "Rupees before GST, for customers in India." : "USD before tax."} Plans renew monthly. Unused credits expire. No top-ups or automatic overages. Cancel in Billing.</p>
        <details>
          <summary>How Rendr counts credits</summary>
          <p>GPU time includes startup and idle time, at {RATES} credits an hour. Narration costs 5 credits per 600 characters, effects 1 per 5 seconds and music 6 per 30 seconds. Each clip rounds up. Reusing a cached clip is free.</p>
        </details>
      </div>
    </>
  );
}

/**
 * rendr's skills, bought once (core's SKILLS), on the pricing page: the same $29 in US dollars for every visitor. It
 * leads to Billing, which a new account reaches through the paywall, where the skills are offered too.
 */
export function SkillsOffer() {
  return (
    <article id="skills" className="plan-card skills-offer">
      <div className="plan-heading"><h3>Just the skills</h3><span>Pay once</span></div>
      <div className="skills-offer-body">
        <div>
          <p className="plan-price"><strong>{formatPrice(SKILLS.amount)}</strong> once, USD before tax</p>
          <ul className="plan-gives">
            <Gives icon="skills"><b>All of Rendr&apos;s skills</b>, yours to keep</Gives>
            <Gives icon="shorts">Build films in your own Blender, with your own voice</Gives>
            <Gives icon="gpus">Cloud GPUs and Rendr&apos;s narrator take a plan</Gives>
          </ul>
        </div>
        <a className="btn" href="/dashboard?tab=billing#skills">Get the skills</a>
      </div>
    </article>
  );
}
