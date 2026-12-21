"use server";

import { isHeardFrom, isPlan } from "@rendr/core/account";
import { EVENTS, eventId } from "@rendr/core/analytics";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { accountStore } from "../../../lib/accounts.ts";
import { safeNext } from "../../../lib/next-path.ts";
import { CHECKOUT_NEXT, ONBOARDING, onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { track } from "../../../lib/posthog.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { skills } from "../../../lib/skills.ts";
import { subscriptions } from "../../../lib/subscriptions.ts";
import { currentUser } from "../../../lib/user.ts";

/** Where the person goes once onboarding is done (a path on this site), as the step's form carries it. */
function nextOf(form: FormData): string | undefined {
  const next = form.get("next");
  return typeof next === "string" && next ? next : undefined;
}

/** Records where the person heard of rendr (one of the chips), then sends them on to choosing a plan. */
export async function saveHeardFrom(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.source}`);
  const next = nextOf(form);
  const source = form.get("source");
  if (!isHeardFrom(source)) redirect(`${ONBOARDING.source}?${new URLSearchParams({ error: "choose", ...(next && { next }) })}`);
  const store = accountStore();
  await store.saveHeardFrom(user.id, user.email, source);
  // One per account, however often a stale tab sends the answer again.
  await track({ event: EVENTS.heardFrom, userId: user.id, id: eventId(EVENTS.heardFrom, user.id), properties: { source }, set: { heard_from: source } });
  redirect(onboardingPath(onboardingStep(await store.account(user.id)), { next }));
}

/**
 * Starts a checkout for the plan chosen on the paywall. Dodo sends the person back to the paywall, which waits there
 * for the payment's webhook to add the plan and then opens the dashboard, or the sign-in they came from (`next`).
 */
export async function choosePlan(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.plan}`);
  const next = nextOf(form);
  const paywall = (subscription: string) => onboardingPath("plan", { next, subscription });
  const store = accountStore();
  const account = await store.account(user.id);
  const step = onboardingStep(account);
  // Already past it (paid in another tab, say), or not there yet.
  if (step !== "plan") redirect(onboardingPath(step, { next }));
  const plan = form.get("plan");
  if (!isPlan(plan) || !user.email || !account) redirect(paywall("error"));
  let destination: string;
  try {
    const back = new URL(paywall("pending"), await siteOrigin());
    const checkout = await subscriptions(store).checkout({ id: user.id, email: user.email }, plan, back.href);
    // Another plan's checkout, started in the last 15 minutes, is still open: Dodo can't take two.
    destination = checkout ?? paywall("busy");
    if (checkout) {
      // The checkout may be one started earlier, returning to that one's address: the paywall goes by this instead.
      (await cookies()).set(CHECKOUT_NEXT.name, safeNext(next), {
        path: CHECKOUT_NEXT.path, maxAge: CHECKOUT_NEXT.maxAge, httpOnly: true, sameSite: "lax", secure: true,
      });
      await track({ event: EVENTS.subscriptionCheckout, userId: user.id, properties: { plan, from: "onboarding" } });
    }
  } catch (error) {
    console.error("rendr: couldn't start a plan's checkout", error);
    redirect(paywall("error"));
  }
  redirect(destination);
}

/**
 * Starts a checkout for the skills, bought once ($29), from the paywall. As with a plan, Dodo sends the person back to
 * the paywall, which waits for the payment's webhook and then opens the dashboard or `next`.
 */
export async function chooseSkills(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.plan}`);
  const next = nextOf(form);
  const paywall = (outcome: string) => onboardingPath("plan", { next, skills: outcome });
  const store = accountStore();
  const account = await store.account(user.id);
  const step = onboardingStep(account);
  if (step !== "plan") redirect(onboardingPath(step, { next }));
  if (!user.email || !account) redirect(paywall("error"));
  let destination: string;
  try {
    const back = new URL(paywall("pending"), await siteOrigin());
    const checkout = await skills(store).checkout({ id: user.id, email: user.email }, back.href);
    // None: the account owns them already (bought in another tab, say).
    destination = checkout ?? onboardingPath(undefined, { next });
    if (checkout) {
      (await cookies()).set(CHECKOUT_NEXT.name, safeNext(next), {
        path: CHECKOUT_NEXT.path, maxAge: CHECKOUT_NEXT.maxAge, httpOnly: true, sameSite: "lax", secure: true,
      });
      await track({ event: EVENTS.skillsCheckout, userId: user.id, properties: { from: "onboarding" } });
    }
  } catch (error) {
    console.error("rendr: couldn't start the skills' checkout", error);
    redirect(paywall("error"));
  }
  redirect(destination);
}
