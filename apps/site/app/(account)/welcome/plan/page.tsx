import { formatPrice, PLAN_IDS, PLANS, PRICES, SKILLS, type Plan } from "@rendr/core/account";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { Mark } from "../../../../components/mark.tsx";
import { accountStore } from "../../../../lib/accounts.ts";
import { visitorCurrency } from "../../../../lib/currency.ts";
import { param } from "../../../../lib/next-path.ts";
import { CHECKOUT_NEXT, endsAtSignIn, ONBOARDING, onboardingPath, onboardingStep } from "../../../../lib/onboarding.ts";
import { currentUser } from "../../../../lib/user.ts";
import { Icon } from "../../icons.tsx";
import { choosePlan, chooseSkills } from "../actions.ts";
import { SignOut, Steps } from "../steps.tsx";
import { Confirming } from "./confirming.tsx";

export const dynamic = "force-dynamic";

/** The plan picked out for people who don't know which to choose. */
const FEATURED: Plan = "pro";

/**
 * Onboarding's paywall: after saying where they heard of rendr, a person chooses a plan, or buys the skills once, before
 * the dashboard or before approving a sign-in (`next`). Dodo's checkout sends them back here (`?subscription=pending`
 * for a plan, `?skills=pending` for the skills) to wait for its webhook, then on to the dashboard or `next`.
 */
export default async function PaywallPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.plan}`);
  const [account, request, query, jar] = await Promise.all([accountStore().account(user.id), headers(), searchParams, cookies()]);
  const step = onboardingStep(account);
  if (step !== "plan") {
    // Paid: on to the destination of the checkout chosen last, which a reused checkout's address may not name.
    const chosen = step ? undefined : jar.get(CHECKOUT_NEXT.name)?.value;
    redirect(onboardingPath(step, chosen ? { next: chosen } : query));
  }
  const next = param(query.next);
  const signingIn = endsAtSignIn(next);

  const notice = param(query.subscription);
  const bought = param(query.skills);
  // Dodo adds the checkout's outcome to the address it sends people back to.
  const failed = ["failed", "cancelled"].includes(param(query.status) ?? "");
  const waiting = (notice === "pending" || bought === "pending") && !failed;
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
          <h1>{waiting ? "Almost there" : "Choose your plan"}</h1>
          <p className="auth-lede">
            {waiting
              ? `Dodo Payments sent you back to rendr. We're waiting for them to confirm your ${bought === "pending" ? "payment" : "plan"}.`
              : `${signingIn ? "Choose a plan, then you'll approve your sign-in. " : ""}One monthly plan for finished 3D videos and Blender rendering, rendr's skills included. Cancel anytime in Billing.`}
          </p>
        </header>

        {waiting ? (
          <div className="paywall-pending">
            <Confirming
              again={onboardingPath("plan", bought === "pending" ? { next, skills: "pending" } : { next, subscription: "pending" })}
              then={signingIn ? "Your sign-in opens" : "Your dashboard opens"}
            />
            <a className="ui-button ui-button-ghost" href={onboardingPath("plan", { next })}>
              Choose a different plan
            </a>
          </div>
        ) : (
          <>
            {(failed || notice === "error" || notice === "busy" || bought === "error") && (
              <p className="message message-bad paywall-message" role="alert">
                <Icon name="alert" />
                {notice === "busy"
                  ? "A checkout you started for another plan is still open. Finish it, or try again in 15 minutes."
                  : failed
                    ? "Your payment didn't go through, and nothing was charged. Choose again to try again."
                    : "We couldn't start that checkout. Try again in a minute."}
              </p>
            )}
            <div className="paywall-grid">
              {PLAN_IDS.map((id) => {
                const plan = { ...PLANS[id], ...PRICES[currency][id] };
                const featured = id === FEATURED;
                return (
                  <article key={id} className="paywall-card" data-featured={featured}>
                    <div className="paywall-card-head">
                      <h2>{plan.name}</h2>
                      {featured && <span className="paywall-badge">Most popular</span>}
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
                      <button type="submit" className={`ui-button ui-button-block paywall-choose${featured ? " ui-button-primary" : ""}`}>
                        Choose {plan.name}
                      </button>
                    </form>
                  </article>
                );
              })}
            </div>
            <article className="paywall-card paywall-skills" aria-labelledby="skills-title">
              <div className="paywall-skills-text">
                <div className="paywall-card-head">
                  <h2 id="skills-title">Just the skills</h2>
                  <span className="paywall-badge">Pay once</span>
                </div>
                <p className="paywall-price">
                  <strong>{formatPrice(SKILLS.amount)}</strong> once
                </p>
                <ul>
                  <li>
                    <Icon name="check" />
                    <span><b>All of rendr&apos;s skills</b>, yours to keep</span>
                  </li>
                  <li>
                    <Icon name="check" />
                    <span>Build films in your own Blender, with your own voice</span>
                  </li>
                  <li>
                    <Icon name="check" />
                    <span>Cloud GPUs and rendr&apos;s narrator take a plan</span>
                  </li>
                </ul>
              </div>
              <form action={chooseSkills}>
                {next && <input type="hidden" name="next" value={next} />}
                <button type="submit" className="ui-button ui-button-block paywall-choose">
                  Get the skills
                </button>
              </form>
            </article>
            <div className="paywall-foot">
              <p>
                {currency === "INR" ? "Plans in rupees before GST, for customers in India; the skills in USD before tax." : "USD before tax."} Plans renew
                monthly. Unused credits expire. No top-ups or automatic overages.
              </p>
            </div>
          </>
        )}
        <SignOut email={user.email} />
      </main>
    </div>
  );
}
