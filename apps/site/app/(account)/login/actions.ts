"use server";

import { redirect } from "next/navigation";

import { safeNext } from "../../../lib/next-path";
import { siteOrigin } from "../../../lib/site";
import { createClient } from "../../../lib/supabase/server";

function backToLogin(next: string, problem: string): never {
  redirect(`/login?${new URLSearchParams({ next, error: problem })}`);
}

async function callback(next: string): Promise<string> {
  return `${await siteOrigin()}/auth/callback?${new URLSearchParams({ next })}`;
}

export async function signInWithEmail(form: FormData): Promise<void> {
  const next = safeNext(String(form.get("next") ?? ""));
  const email = String(form.get("email") ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) backToLogin(next, "email");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: await callback(next) } });
  if (error) {
    console.error(`Couldn't send a sign-in email: ${error.message}`);
    backToLogin(next, "send");
  }
  redirect(`/login?${new URLSearchParams({ next, sent: "1" })}`);
}

export async function signInWithGoogle(form: FormData): Promise<void> {
  const next = safeNext(String(form.get("next") ?? ""));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: await callback(next) } });
  if (error || !data.url) {
    console.error(`Couldn't start Google sign-in: ${error?.message ?? "no address"}`);
    backToLogin(next, "google");
  }
  redirect(data.url);
}
