import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "../next-path";
import { supabasePublic } from "./env";

/** Pages that need a signed-in person. */
const PROTECTED = ["/dashboard", "/device"];

/**
 * Refreshes the person's Supabase session on each page view (the one place it's refreshed: refreshing in
 * two places can sign them out), and sends anyone signed out from a protected page to the sign-in page.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = supabasePublic();
  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Nothing may run between creating the client and this call, or sessions can end at random.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;

  if (!signedIn && PROTECTED.some((page) => path === page || path.startsWith(`${page}/`))) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = new URLSearchParams({ next: `${path}${request.nextUrl.search}` }).toString();
    return redirectKeepingCookies(login, response);
  }
  if (signedIn && path === "/login") {
    return redirectKeepingCookies(new URL(safeNext(request.nextUrl.searchParams.get("next")), request.url), response);
  }
  return response;
}

/** A redirect that still carries the refreshed session's cookies. */
function redirectKeepingCookies(url: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}
