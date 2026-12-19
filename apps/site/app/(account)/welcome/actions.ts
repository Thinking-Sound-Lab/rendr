"use server";

import { isHeardFrom, isPlan } from "@rendr/core/account";
import { EVENTS, eventId } from "@rendr/core/analytics";
import { redirect } from "next/navigation";

import { accountStore } from "../../../lib/accounts.ts";
import { ONBOARDING, onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { track } from "../../../lib/posthog.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { subscriptions } from "../../../lib/subscriptions.ts";
import { currentUser } from "../../../lib/user.ts";

/** Records where the person heard of rendr (one of the chips), then sends them on to choosing a plan. */
export async function saveHeardFrom(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.source}`);
  const source = form.get("source");
  if (!isHeardFrom(source)) redirect(`${ONBOARDING.source}?error=choose`);
  const store = accountStore();
  await store.saveHeardFrom(user.id, user.email, source);
  // One per account, however often a stale tab sends the answer again.
  await track({ event: EVENTS.heardFrom, userId: user.id, id: eventId(EVENTS.heardFrom, user.id), properties: { source }, set: { heard_from: source } });
  redirect(onboardingPath(onboardingStep(await store.account(user.id))));
}

/**
 * Starts a checkout for the plan chosen on the paywall. Dodo sends the person back to the paywall, which waits there
 * for the payment's webhook to add the plan and then opens the dashboard.
 */
export async function choosePlan(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.plan}`);
  const store = accountStore();
  const account = await store.account(user.id);
  const step = onboardingStep(account);
  // Already past it (paid in another tab, say), or not there yet.
  if (step !== "plan") redirect(onboardingPath(step));
  const plan = form.get("plan");
  if (!isPlan(plan) || !user.email || !account) redirect(`${ONBOARDING.plan}?subscription=error`);
  let destination: string;
  try {
    const back = new URL(`${ONBOARDING.plan}?subscription=pending`, await siteOrigin());
    const checkout = await subscriptions(store).checkout({ id: user.id, email: user.email }, plan, back.href);
    // Another plan's checkout, started in the last 15 minutes, is still open: Dodo can't take two.
    destination = checkout ?? `${ONBOARDING.plan}?subscription=busy`;
    if (checkout) await track({ event: EVENTS.subscriptionCheckout, userId: user.id, properties: { plan, from: "onboarding" } });
  } catch (error) {
    console.error("rendr: couldn't start a plan's checkout", error);
    redirect(`${ONBOARDING.plan}?subscription=error`);
  }
  redirect(destination);
}
