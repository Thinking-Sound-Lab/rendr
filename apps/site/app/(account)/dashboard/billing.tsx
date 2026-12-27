import { audioRates, formatAudioRates, formatPrice, formatUsd, PLAN_IDS, PLANS, PRICES, type Subscription } from "@rendr/core/account";

import { PlanCard, POPULAR } from "../../../components/app/plan-cards";
import { Message, PageTitle, Part } from "../../../components/app/shell";
import button from "../../../components/app/shell.module.css";
import cards from "../../../components/app/plan-cards.module.css";
import { GPU_RATES } from "../../../components/prices";
import { planOptions } from "../../../lib/plan-options.ts";
import { manageSubscription } from "./actions.ts";
import css from "./dashboard.module.css";
import { CreditsBar, monthly } from "./plan.tsx";
import type { DashboardProps } from "./view.tsx";

/** What audio costs without a plan. */
const AUDIO_PRICES = formatAudioRates(audioRates({}));
/** Each GPU's rate, cheapest first, like "L4 60, A10G 75, …". */
const RATES = GPU_RATES.map(({ machine, credits }) => `${machine.gpu} ${credits}`).join(", ");

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const amount = (credits: number, digits = 2) => credits.toLocaleString("en-US", { maximumFractionDigits: digits });
const words = (text: string) => text.replace(/[-_]/g, " ").replace(/^./, first => first.toUpperCase());

/** What the database calls each credit entry, in words. Refunds and disputes read well as they are. */
const ACTIVITY: Record<string, string> = { grant: "Credits added", gpu: "GPU time" };

function PaymentNotice({ notice }: { notice?: string }) {
  if (notice === "pending") return <Message>Credit changes appear after payment confirmation. <a href="/dashboard?tab=billing">Refresh billing</a></Message>;
  if (notice === "busy") return <Message>An existing checkout is pending. Finish it or try again in 15 minutes.</Message>;
  if (notice === "error") return <Message tone="bad">We couldn’t confirm that billing request. Check your plan and payment history. Allow 15 minutes before retrying an upgrade.</Message>;
  return null;
}

/** The plan they have: what's left of it, when it renews, and the way to change or cancel it. */
function YourPlan({ subscription: sub }: { subscription: Subscription }) {
  const expired = sub.until <= Date.now();
  const ends = expired ? "Ended" : sub.cancelling || sub.status !== "active" ? "Paid through" : "Renews";
  return (
    <section className={css.plan} aria-labelledby="your-plan">
      <div>
        <h2 id="your-plan">{PLANS[sub.plan].name}<span data-active={!expired && sub.status === "active" && !sub.cancelling}>{expired ? "Period ended" : sub.cancelling && sub.status === "active" ? "Won’t renew" : words(sub.status)}</span></h2>
        <p className={css.figure}><b>{amount(sub.credits)}</b> of {amount(monthly(sub))} credits left</p>
        <CreditsBar subscription={sub} />
        <p>{ends} {date.format(sub.until)}</p>
      </div>
      <form action={manageSubscription}><button className={button.button} name="plan" value="portal">Manage or cancel plan</button></form>
    </section>
  );
}

/** The monthly plans, with what each one's button does for this person: choose it, or upgrade to it at a price they agree to. */
function Plans({ subscription, currency: visitor }: Pick<DashboardProps, "subscription" | "currency">) {
  const { current, canChoose, upgrades } = planOptions(subscription);
  // A subscription that rules out a new checkout (active, cancelled or on hold) keeps its own currency.
  const currency = subscription && !canChoose ? subscription.currency ?? "USD" : visitor;
  const money = (price: number) => formatPrice(price, currency);
  return (
    <>
      <div className={cards.plans} data-cards={3}>
        {PLAN_IDS.map(id => {
          const plan = PRICES[currency][id];
          const extra = current && { price: plan.amount - PRICES[currency][current.plan].amount, credits: plan.credits - PRICES[currency][current.plan].credits };
          return (
            <PlanCard key={id} id={id} currency={currency} badge={current?.plan === id ? "Your plan" : canChoose && id === POPULAR ? "Most popular" : undefined}>
              {(canChoose || upgrades.includes(id)) && (
                <form action={manageSubscription} className={css.choose}>
                  <input type="hidden" name="plan" value={id} />
                  {current && extra && <>
                    <input type="hidden" name="from" value={current.plan} />
                    <label><input type="checkbox" name="confirm" value="upgrade" required /><span>Pay {money(extra.price)} now plus applicable tax for {amount(extra.credits)} extra credits. Renews at {money(plan.amount)}/month. Your renewal date may move to one month from today.</span></label>
                  </>}
                  <button className={cards.choose} type="submit">{current ? "Upgrade to" : "Choose"} {PLANS[id].name}</button>
                </form>
              )}
            </PlanCard>
          );
        })}
      </div>
      <div className={css.small}>
        <p>{currency === "INR" ? "Rupees before GST, for customers in India." : "USD before tax."} Plans renew monthly. Unused credits expire. No top-ups or automatic overages. Cancel in Billing.</p>
        <details>
          <summary>How Rendr counts credits</summary>
          <p>GPU time includes startup and idle time, at {RATES} credits an hour. Narration costs 5 credits per 600 characters, effects 1 per 5 seconds and music 6 per 30 seconds. Each clip rounds up. Reusing a cached clip is free.</p>
        </details>
      </div>
    </>
  );
}

export function BillingTab({ subscription: sub, currency, balanceMicros, credits, paymentNotice }: DashboardProps) {
  const { canChoose, upgrades } = planOptions(sub);
  return (
    <>
      <PageTitle title="Billing" />
      <div className={css.notice}>
        <PaymentNotice notice={paymentNotice} />
        {sub && <YourPlan subscription={sub} />}
        {balanceMicros !== 0 && (
          <p><b>Prepaid balance: {formatUsd(balanceMicros)}.</b> {sub ? "Kept separately. After a cancelled plan ends, new jobs can use your prepaid balance again." : `It pays for GPU time in dollars until you choose a plan. ${AUDIO_PRICES}`}</p>
        )}
      </div>
      <Part id="plans" title={canChoose ? "Choose a plan" : upgrades.length > 0 ? "Upgrade your plan" : "Plans"}><Plans subscription={sub} currency={currency} /></Part>
      {credits.length > 0 && (
        <Part id="activity" title="Recent credit activity">
          <table className={css.activity}>
            <thead><tr><th scope="col">Activity</th><th scope="col">Date</th><th scope="col">Credits</th></tr></thead>
            <tbody>{credits.map((entry, index) => (
              <tr key={index}><td>{ACTIVITY[entry.kind] ?? words(entry.kind)}</td><td>{date.format(entry.at)}</td><td>{entry.credits > 0 && "+"}{amount(entry.credits, 4)}</td></tr>
            ))}</tbody>
          </table>
        </Part>
      )}
    </>
  );
}
