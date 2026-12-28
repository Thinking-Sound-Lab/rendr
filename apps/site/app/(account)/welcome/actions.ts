"use server";

import { isHeardFrom, isPlan } from "@rendr/core/account";
import { EVENTS, eventId } from "@rendr/core/analytics";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { accountStore } from "../../../lib/accounts.ts";
import { safeNext } from "../../../lib/next-path.ts";
import { canCheckOut, CHECKOUT_NEXT, ONBOARDING, onboardingNext, onboardingPath } from "../../../lib/onboarding.ts";
import { track } from "../../../lib/posthog.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { skillCheckout, skillErrorCode } from "../../../lib/skill.ts";
import { BUY_SKILL, SKILL_THANKS } from "../../../lib/skill-links.ts";
import { subscriptions } from "../../../lib/subscriptions.ts";
import { currentUser } from "../../../lib/user.ts";

/** Where the person goes once onboarding is done (a path on this site), as the step's form carries it. */
function nextOf(form: FormData): string | undefined {
  const next = form.get("next");
  return typeof next === "string" && next ? next : undefined;
}

/** Whether they came to buy the 3D animation skill, as the step's form carries it. */
function buyOf(form: FormData): "skill" | undefined {
  return form.get("buy") === "skill" ? "skill" : undefined;
}

/** Records where the person heard of rendr (one of the chips), then sends them on to choosing a plan. */
export async function saveHeardFrom(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.source}`);
  const next = nextOf(form);
  const buy = buyOf(form);
  const source = form.get("source");
  if (!isHeardFrom(source)) redirect(`${ONBOARDING.source}?${new URLSearchParams({ error: "choose", ...(next && { next }), ...(buy && { buy }) })}`);
  const store = accountStore();
  await store.saveHeardFrom(user.id, user.email, source);
  // One per account, however often a stale tab sends the answer again.
  await track({ event: EVENTS.heardFrom, userId: user.id, id: eventId(EVENTS.heardFrom, user.id), properties: { source }, set: { heard_from: source } });
  redirect(onboardingNext(await store.account(user.id), { next, buy }));
}

/**
 * Starts a checkout for the 3D animation skill, sold once beside the plans. It's billed to the account's email, where
 * Dodo sends the download, and Dodo sends the person on to the skill's thank-you page: it adds no plan to wait for.
 */
export async function buySkill(): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?${new URLSearchParams({ next: BUY_SKILL })}`);
  const account = await accountStore().account(user.id);
  if (!canCheckOut(account)) redirect(BUY_SKILL);
  let destination: string | undefined;
  try {
    destination = await skillCheckout(await siteOrigin(), user);
    if (destination) await track({ event: EVENTS.skillCheckout, userId: user.id });
  } catch (error) {
    console.error("rendr: couldn't start a skill checkout", skillErrorCode(error));
    redirect(onboardingPath("plan", { buy: "skill", subscription: "error" }));
  }
  redirect(destination ?? SKILL_THANKS);
}

/**
 * Starts a checkout for the plan chosen on the paywall. Dodo sends the person back to the paywall, which waits there
 * for the payment's webhook to add the plan and then opens the dashboard, or the sign-in they came from (`next`).
 */
export async function choosePlan(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.plan}`);
  const next = nextOf(form);
  // Someone who came for the skill may have a prepaid balance, which only `buy` shows the paywall to, there and back.
  const buy = buyOf(form);
  const paywall = (subscription: string) => onboardingPath("plan", { next, buy, subscription });
  const store = accountStore();
  const account = await store.account(user.id);
  // Already has a plan (paid in another tab, say), or hasn't answered the question yet.
  if (!canCheckOut(account)) redirect(onboardingNext(account, { next, buy }));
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
