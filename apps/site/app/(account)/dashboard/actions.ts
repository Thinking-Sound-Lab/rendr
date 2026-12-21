"use server";

import { skills } from "../../../lib/skills.ts";
import { subscriptions } from "../../../lib/subscriptions.ts";

import { isPlan } from "@rendr/core/account";
import { EVENTS } from "@rendr/core/analytics";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { accountServices, accountStore } from "../../../lib/accounts";
import { rememberCheckout } from "../../../lib/checkout-next.ts";
import { checkoutReturn, onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { track } from "../../../lib/posthog.ts";
import { siteOrigin } from "../../../lib/site";
import { createClient } from "../../../lib/supabase/server";
import { currentUser } from "../../../lib/user";

/** Revokes one of the person's devices: that rendr command's next request is refused. Like Devices, it needs a plan. */
export async function revokeDevice(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { keys, store } = accountServices();
  const step = onboardingStep(await store.account(user.id));
  if (step) redirect(onboardingPath(step));
  const id = String(form.get("id") ?? "");
  if (id) await keys.revoke(id, user.id);
  revalidatePath("/dashboard");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function manageSubscription(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  const path = "/dashboard?tab=billing";
  const target = form.get("plan");
  const store = accountStore();
  const account = await store.account(user.id);
  const current = account?.subscription;
  const url = new URL(path, await siteOrigin());
  let destination: string;
  try {
    const billing = subscriptions(store);
    if (target === "portal" && current) {
      destination = await billing.portal(current, url.href);
    } else if (isPlan(target) && user.email && account) {
      url.searchParams.set("subscription", "pending");
      if (current && (current.until > Date.now() || !["cancelled", "expired", "failed"].includes(current.status))) {
        if (form.get("confirm") !== "upgrade" || form.get("from") !== current.plan) throw new Error("Confirm the new price");
        await billing.upgrade(current, target);
        await track({ event: EVENTS.subscriptionUpgrade, userId: user.id, properties: { from: current.plan, to: target } });
        destination = url.href;
      } else {
        if (form.has("from")) throw new Error("Reload billing");
        // Back through the paywall, which goes on to the checkout chosen last: this one may be handed out again there.
        const pending = path + "&subscription=pending";
        const checkout = await billing.checkout({ id: user.id, email: user.email }, target,
          new URL(checkoutReturn("subscription", pending), url).href);
        destination = checkout ?? path + "&subscription=busy";
        // Another plan's checkout still open (busy) didn't start one.
        if (checkout) {
          await rememberCheckout(pending);
          await track({ event: EVENTS.subscriptionCheckout, userId: user.id, properties: { plan: target } });
        }
      }
    } else throw new Error("Invalid selection");
  } catch {
    redirect(path + "&subscription=error");
  }
  redirect(destination);
}

/**
 * Starts a checkout for the skills, bought once, from Billing: for an account whose plan or prepaid balance includes
 * them now, to keep them for good. Dodo sends the person back through the paywall to Billing, which says the skills
 * appear once it confirms.
 */
export async function buySkills(): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  const path = "/dashboard?tab=billing";
  const store = accountStore();
  const account = await store.account(user.id);
  let destination: string;
  try {
    if (!user.email || !account) throw new Error("No account");
    // Back through the paywall, which goes on to the checkout chosen last: this one may be handed out again there.
    const pending = path + "&skills=pending";
    const checkout = await skills(store).checkout({ id: user.id, email: user.email },
      new URL(checkoutReturn("skills", pending), await siteOrigin()).href);
    // None: the account owns them already.
    destination = checkout ?? path;
    if (checkout) {
      await rememberCheckout(pending);
      await track({ event: EVENTS.skillsCheckout, userId: user.id, properties: { from: "billing" } });
    }
  } catch {
    redirect(path + "&skills=error");
  }
  redirect(destination);
}
