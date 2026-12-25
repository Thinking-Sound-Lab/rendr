import { formatPrice, PLAN_IDS, PLANS, PRICES, type Plan } from "@rendr/core/account";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { Mark } from "../../../../components/mark.tsx";
import { accountStore } from "../../../../lib/accounts.ts";
import { visitorCurrency } from "../../../../lib/currency.ts";
import { param } from "../../../../lib/next-path.ts";
import { canCheckOut, CHECKOUT_NEXT, endsAtSignIn, ONBOARDING, onboardingPath, onboardingStep } from "../../../../lib/onboarding.ts";
import { SKILL_PRICE } from "../../../../lib/skill-price.ts";
import { currentUser } from "../../../../lib/user.ts";
import { Icon } from "../../icons.tsx";
import { buySkill, choosePlan } from "../actions.ts";
import { SignOut, Steps } from "../steps.tsx";
import { Confirming } from "./confirming.tsx";

export const dynamic = "force-dynamic";

/** The plan picked out for people who don't know which to choose. */
const FEATURED: Plan = "pro";

/**
 * Onboarding's paywall: after saying where they heard of rendr, a person chooses a plan before the dashboard, or before
 * approving a sign-in (`next`). Dodo's checkout sends them back here (`?subscription=pending`) to wait for its webhook,
 * then on to the dashboard or `next`. The 3D animation skill is sold here too, once, and its page's Buy button leads here
 * (`?buy=skill`). It isn't offered to someone approving a sign-in, which takes a plan.
 */
export default async function PaywallPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.plan}`);
  const [account, request, query, jar] = await Promise.all([accountStore().account(user.id), headers(), searchParams, cookies()]);
  const step = onboardingStep(account);
  const buying = param(query.buy) === "skill" && canCheckOut(account);
  // An account with a prepaid balance from before plans skips the paywall, unless it came to buy the skill.
  if (step !== "plan" && !(step === undefined && buying)) {
    // Paid: on to the destination of the checkout chosen last, which a reused checkout's address may not name.
    const chosen = step ? undefined : jar.get(CHECKOUT_NEXT.name)?.value;
    redirect(onboardingPath(step, chosen ? { next: chosen } : query));
  }
  const next = param(query.next);
  const buy = buying ? "skill" : undefined;
  const signingIn = endsAtSignIn(next);

  const notice = param(query.subscription);
  // Dodo adds the checkout's outcome to the address it sends people back to.
  const failed = ["failed", "cancelled"].includes(param(query.status) ?? "");
  const waiting = notice === "pending" && !failed;
  const skill = !signingIn;
  const featuredPlan = buying && skill ? undefined : FEATURED;
  const currency = visitorCurrency(request);
  const money = (amount: number) => formatPrice(amount, currency);

  return (
    <div className="app-root paywall">
      <a className="auth-back" href="/" aria-label="Back to rendr's home page">
        <Icon name="back" />
      </a>
      <main className="paywall-main">
        <header className="paywall-head">
          <span className="auth-mark">
            <Mark size={52} tone="dark" />
          </span>
          <Steps at={2} of={2} />
          <h1>{waiting ? "Almost there" : skill ? "Choose how to start" : "Choose your plan"}</h1>
          <p className="auth-lede">
            {waiting
              ? "Dodo Payments sent you back to rendr. We're waiting for them to confirm your plan."
              : skill
                ? "Subscribe to make finished 3D videos on our cloud GPUs, or buy the skill once and use your own computer."
                : "Choose a plan, then you'll approve your sign-in. One monthly plan for finished 3D videos and Blender rendering. Cancel anytime in Billing."}
          </p>
        </header>

        {waiting ? (
          <div className="paywall-pending">
            <Confirming again={onboardingPath("plan", { next, buy, subscription: "pending" })} then={signingIn ? "Your sign-in opens" : "Your dashboard opens"} />
            <a className="ui-button ui-button-ghost" href={onboardingPath("plan", { next, buy })}>
              Choose a different plan
            </a>
          </div>
        ) : (
          <>
            {(failed || notice === "error" || notice === "busy") && (
              <p className="message message-bad paywall-message" role="alert">
                <Icon name="alert" />
                {notice === "busy"
                  ? "A checkout you started for another plan is still open. Finish it, or try again in 15 minutes."
                  : failed
                    ? "Your payment didn't go through, and nothing was charged. Choose a plan to try again."
                    : "We couldn't start that checkout. Try again in a minute."}
              </p>
            )}
            <div className="paywall-grid" data-skill={skill}>
              {PLAN_IDS.map((id) => {
                const plan = { ...PLANS[id], ...PRICES[currency][id] };
                const featured = id === featuredPlan;
                return (
                  <article key={id} className="paywall-card" data-featured={featured}>
                    <div className="paywall-card-head">
                      <h2>{plan.name}</h2>
                      {id === FEATURED && <span className="paywall-badge">Most popular</span>}
                    </div>
                    <p className="paywall-price">
                      <strong>{money(plan.amount)}</strong> / month
                    </p>
                    <ul>
                      <li>
                        <Icon name="check" />
                        <span>
                          <b>{plan.credits.toLocaleString("en-US")} credits</b> per month
                        </span>
                      </li>
                      <li>
                        <Icon name="check" />
                        <span>About {plan.credits / 100} finished Shorts per month</span>
                      </li>
                      <li>
                        <Icon name="check" />
                        <span>{plan.gpus === 1 ? "1 GPU at a time" : `Up to ${plan.gpus} GPUs at once`}</span>
                      </li>
                    </ul>
                    <form action={choosePlan}>
                      <input type="hidden" name="plan" value={id} />
                      {next && <input type="hidden" name="next" value={next} />}
                      {buy && <input type="hidden" name="buy" value={buy} />}
                      <button type="submit" className={`ui-button ui-button-block paywall-choose${featured ? " ui-button-primary" : ""}`}>
                        Choose {plan.name}
                      </button>
                    </form>
                  </article>
                );
              })}
              {skill && (
                <article className="paywall-card" data-featured={buying}>
                  <div className="paywall-card-head">
                    <h2>3D animation skill</h2>
                  </div>
                  <p className="paywall-price">
                    <strong>{SKILL_PRICE}</strong> once
                  </p>
                  <ul>
                    <li>
                      <Icon name="check" />
                      <span>
                        <b>Two skills</b> for Claude or Codex, in one download
                      </span>
                    </li>
                    <li>
                      <Icon name="check" />
                      <span>Uses Blender on your computer and your own voice</span>
                    </li>
                    <li className="paywall-without">
                      <Icon name="info" />
                      <span>No credits, cloud GPUs or updates. Every plan includes both skills.</span>
                    </li>
                  </ul>
                  <form action={buySkill}>
                    <button type="submit" className={`ui-button ui-button-block paywall-choose${buying ? " ui-button-primary" : ""}`}>
                      Buy the skill
                    </button>
                  </form>
                </article>
              )}
            </div>
            <div className="paywall-foot">
              <p>
                {currency === "INR" ? "Rupees before GST, for customers in India." : "USD before tax."} Plans renew monthly. Unused credits
                expire. No top-ups or automatic overages.
                {skill && ` The skill is ${SKILL_PRICE} in US dollars before tax, paid once.`}
              </p>
            </div>
          </>
        )}
        <SignOut email={user.email} />
      </main>
    </div>
  );
}
