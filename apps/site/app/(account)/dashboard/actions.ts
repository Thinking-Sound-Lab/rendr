"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts";
import { createClient } from "../../../lib/supabase/server";
import { currentUser } from "../../../lib/user";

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
