import { EVENTS, eventId } from "@rendr/core/analytics";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "../../../lib/next-path";
import { track } from "../../../lib/posthog.ts";
import { createClient } from "../../../lib/supabase/server";

/** A first sign-in: Supabase made the user moments before this one signed them in. */
const NEW_USER_MS = 2 * 60_000;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const code = params.get("code");

  if (code && !params.has("error")) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (data.user) await recordSignIn(data.user);
      return NextResponse.redirect(new URL(next, request.url));
    }
    console.error(`Google sign-in failed: ${error.message}`);
  }

  return NextResponse.redirect(new URL(`/login?${new URLSearchParams({ next, error: "google" })}`, request.url));
}

async function recordSignIn(user: User): Promise<void> {
  const created = Date.parse(user.created_at);
  const signedIn = Date.parse(user.last_sign_in_at ?? user.created_at);
  const isNew = Number.isFinite(created) && Number.isFinite(signedIn) && Math.abs(signedIn - created) < NEW_USER_MS;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = [meta.full_name, meta.name].find((value): value is string => typeof value === "string" && value.trim() !== "");
  await track({
    event: isNew ? EVENTS.signedUp : EVENTS.signedIn,
    userId: user.id,
    // One sign-up per account: a second sign-in within NEW_USER_MS gets the same id, so PostHog keeps one.
    ...(isNew ? { id: eventId(EVENTS.signedUp, user.id) } : {}),
    properties: { method: "google" },
    set: { ...(user.email ? { email: user.email } : {}), ...(name ? { name: name.trim() } : {}) },
    setOnce: { signed_up_at: new Date(Number.isFinite(created) ? created : Date.now()).toISOString() },
  });
}
