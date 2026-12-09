"use server";

import { CloudError, TopUps } from "@rendr/core/account";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { accountServices, accountStore } from "../../../lib/accounts";
import { dodoPayments } from "../../../lib/dodo";
import { siteOrigin } from "../../../lib/site";
import { createClient } from "../../../lib/supabase/server";
import { currentUser } from "../../../lib/user";

/** Starts a top-up of the amount chosen, in dollars, and sends the person to Dodo's checkout to pay it. */
export async function startTopUp(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  if (!user.email) redirect("/dashboard?top_up_error=email");
  const cents = Math.round(Number(String(form.get("amount") ?? "")) * 100);
  let url: string;
  try {
    const topUps = new TopUps({ store: accountStore(), payments: dodoPayments() });
    ({ url } = await topUps.start({ id: user.id, email: user.email }, cents, await siteOrigin()));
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
