import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "../../../lib/next-path";
import { createClient } from "../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const code = params.get("code");

  if (code && !params.has("error")) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.error(`Google sign-in failed: ${error.message}`);
  }

  return NextResponse.redirect(new URL(`/login?${new URLSearchParams({ next, error: "google" })}`, request.url));
}
