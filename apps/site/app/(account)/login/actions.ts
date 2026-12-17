"use server";

import { redirect } from "next/navigation";

import { safeNext } from "../../../lib/next-path";
import { siteOrigin } from "../../../lib/site";
import { createClient } from "../../../lib/supabase/server";

export async function signInWithGoogle(form: FormData): Promise<void> {
  const next = safeNext(String(form.get("next") ?? ""));
  const supabase = await createClient();
  const redirectTo = `${await siteOrigin()}/auth/callback?${new URLSearchParams({ next })}`;
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
  if (error || !data.url) {
    console.error(`Couldn't start Google sign-in: ${error?.message ?? "no address"}`);
    redirect(`/login?${new URLSearchParams({ next, error: "google" })}`);
  }
  redirect(data.url);
}
