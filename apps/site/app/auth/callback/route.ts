import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "../../../lib/next-path";
import { createClient } from "../../../lib/supabase/server";

/**
 * Where the sign-in email's link and Google send the person back. The default email template's link
 * arrives with a `code` (opened in the browser that asked for it); a template using {{ .TokenHash }}
 * arrives with `token_hash` and `type`, and works in any browser.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const supabase = await createClient();

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  let error: { message: string } | null = { message: "The link had no code" };
  if (code) ({ error } = await supabase.auth.exchangeCodeForSession(code));
  else if (tokenHash && type) ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));

  if (error) {
    console.error(`Sign-in link failed: ${error.message}`);
    return NextResponse.redirect(new URL(`/login?${new URLSearchParams({ next, error: "link" })}`, request.url));
  }
  return NextResponse.redirect(new URL(next, request.url));
}
