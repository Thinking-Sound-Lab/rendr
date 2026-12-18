"use server";

import { subscriptions, subscriptionsEnabled } from "../../../lib/subscriptions.ts";

import { isPlan, CloudError, TopUps } from "@rendr/core/account";
import { EVENTS } from "@rendr/core/analytics";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { accountServices, accountStore } from "../../../lib/accounts";
import { dodoPayments } from "../../../lib/dodo";
import { track } from "../../../lib/posthog.ts";
import { siteOrigin } from "../../../lib/site";
import { createClient } from "../../../lib/supabase/server";
import { currentUser } from "../../../lib/user";

/** Starts a top-up of the amount chosen, in dollars, and sends the person to Dodo's checkout to pay it. */
export async function startTopUp(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  if (!user.email) redirect("/dashboard?top_up_error=email");
  if (subscriptionsEnabled() || (await accountStore().account(user.id))?.subscription) redirect("/dashboard?tab=billing");
  const cents = Math.round(Number(String(form.get("amount") ?? "")) * 100);
  let url: string;
  try {
    const topUps = new TopUps({ store: accountStore(), payments: dodoPayments() });
    ({ url } = await topUps.start({ id: user.id, email: user.email }, cents, await siteOrigin()));
    await track({ event: EVENTS.topUpCheckout, userId: user.id, properties: { usd: cents / 100 } });
  } catch (error) {
    if (!(error instanceof CloudError)) console.error("rendr: couldn't start a top-up", error);
    redirect(`/dashboard?top_up_error=${error instanceof CloudError && error.code === "invalid" ? "amount" : "provider"}`);
  }
  redirect(url);
}

/** Revokes one of the person's devices: that rendr command's next request is refused. */
export async function revokeDevice(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const id = String(form.get("id") ?? "");
  if (id) await accountServices().keys.revoke(id, user.id);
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
        const checkout = await billing.checkout({ id: user.id, email: user.email }, target, url.href);
        destination = checkout ?? path + "&subscription=busy";
        // Another plan's checkout still open (busy) didn't start one.
        if (checkout) await track({ event: EVENTS.subscriptionCheckout, userId: user.id, properties: { plan: target } });
      }
    } else throw new Error("Invalid selection");
  } catch {
    redirect(path + "&subscription=error");
  }
  redirect(destination);
}
