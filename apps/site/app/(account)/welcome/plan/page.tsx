import { PLAN_IDS, PLANS } from "@rendr/core/account";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { PlanCard, POPULAR, SkillCard } from "../../../../components/app/plan-cards";
import cards from "../../../../components/app/plan-cards.module.css";
import { AppShell, ButtonLink, Message } from "../../../../components/app/shell";
import { SkillAccessHead } from "../../../../components/app/skill-access";
import { accountStore } from "../../../../lib/accounts.ts";
import { visitorCurrency } from "../../../../lib/currency.ts";
import { param } from "../../../../lib/next-path.ts";
import { canCheckOut, CHECKOUT_NEXT, endsAtSignIn, ONBOARDING, onboardingPath, onboardingStep } from "../../../../lib/onboarding.ts";
import { skillAccess, skillAction } from "../../../../lib/skill.ts";
import { SKILL_LINKS, SKILL_THANKS } from "../../../../lib/skill-links.ts";
import { SKILL_PRICE } from "../../../../lib/skill-price.ts";
import { currentUser } from "../../../../lib/user.ts";
import { buySkill, choosePlan } from "../actions.ts";
import { SignOut, Steps } from "../steps.tsx";
import css from "../welcome.module.css";
import { Confirming } from "./confirming.tsx";

export const dynamic = "force-dynamic";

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
  // A bookmarked Buy link (or a click before hydration) can still arrive after the buyer subscribes.
  // Preserve subscription returns and device approvals, which have their own destination.
  if (!step && !buying && param(query.buy) === "skill" && !query.subscription && !query.next) {
    const { state } = await skillAccess(user.id);
    const action = skillAction(state, account?.subscription);
    if (action !== "buy") redirect(SKILL_LINKS[action].href);
  }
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
  const showNotice = failed || notice === "error" || notice === "busy";
  const access = signingIn || waiting ? "none" : (await skillAccess(user.id)).state;
  const skill = !signingIn && access === "none";
  const currency = visitorCurrency(request);
  const skillCard = skill && <SkillCard><form action={buySkill}><button type="submit" className={cards.choose}>Buy the skill</button></form></SkillCard>;

  return (
    <AppShell bare account={<SignOut email={user.email} />}>
      <section className={cards.page} aria-labelledby="page-title">
        {access === "none" ? (
          <>
            <Steps at={2} of={2} />
            <h1 id="page-title">{waiting ? "Almost there" : skill ? "Choose how to start" : "Choose your plan"}</h1>
            <p className={cards.lede}>
              {waiting
                ? "Dodo Payments sent you back to rendr. We're waiting for them to confirm your plan."
                : skill
                  ? "Subscribe for every stickman, 3D and video editing skill, with cloud GPUs, or buy the animation skills once and use your own computer."
                  : <>A monthly plan is required to connect to Rendr’s cloud services. Bought the standalone skill? <a href={SKILL_THANKS}>Download it here</a> to use it on your computer without connecting.</>}
            </p>
          </>
        ) : (
          <SkillAccessHead state={access} />
        )}

        {waiting ? (
          <div className={css.waiting}>
            <Confirming again={onboardingPath("plan", { next, buy, subscription: "pending" })} then={signingIn ? "Your sign-in opens" : "Your dashboard opens"} />
            <ButtonLink href={onboardingPath("plan", { next, buy })}>Choose a different plan</ButtonLink>
          </div>
        ) : (
          <PlanChoices optional={access !== "none"} showNotice={showNotice}>
            {showNotice && (
              <div className={css.notice}>
                <Message tone="bad">
                  {notice === "busy"
                    ? "A checkout you started for another plan is still open. Finish it, or try again in 15 minutes."
                    : failed
                      ? "Your payment didn't go through, and nothing was charged. Choose a plan to try again."
                      : "We couldn't start that checkout. Try again in a minute."}
                </Message>
              </div>
            )}
            <div className={cards.plans} data-cards={skill ? 4 : 3}>
              {buying && skillCard}
              {PLAN_IDS.map(id => (
                <PlanCard key={id} id={id} currency={currency} badge={id === POPULAR ? "Most popular" : undefined}>
                  <form action={choosePlan}>
                    <input type="hidden" name="plan" value={id} />
                    {next && <input type="hidden" name="next" value={next} />}
                    {buy && <input type="hidden" name="buy" value={buy} />}
                    <button type="submit" className={cards.choose}>Choose {PLANS[id].name}</button>
                  </form>
                </PlanCard>
              ))}
              {!buying && skillCard}
            </div>
            <small>
              {currency === "INR" ? "Rupees before GST, for customers in India." : "USD before tax."} Plans renew monthly. Unused credits
              expire. No top-ups or automatic overages.
              {skill && ` The skill is ${SKILL_PRICE} in US dollars before tax, paid once. Every plan includes both of its skills and the video editing ones, with updates.`}
            </small>
          </PlanChoices>
        )}
      </section>
    </AppShell>
  );
}

/** Keep optional upgrades out of the download flow. Show a plan checkout error immediately if one came back. */
function PlanChoices({ optional, showNotice, children }: { optional: boolean; showNotice: boolean; children: ReactNode }) {
  if (!optional) return children;
  return (
    <details className={css.optional} open={showNotice}>
      <summary>Compare optional cloud plans</summary>
      <p className={cards.lede}>Plans include the video editing skills, cloud rendering, AI voiceover and skill updates.</p>
      {children}
    </details>
  );
}
