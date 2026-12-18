import { NextResponse, type NextRequest } from "next/server";

import { homePath } from "./lib/currency";
import { updateSession } from "./lib/supabase/middleware";

// Next.js 15 calls this file middleware.ts (Next.js 16 renames it proxy.ts).
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // The home page is built once per currency (app/home/[currency]), and each visitor gets theirs at "/". Middleware
  // runs before Vercel's cache, so both stay cached and no one sees dollars before rupees.
  if (pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = homePath(request.headers);
    return NextResponse.rewrite(url);
  }
  // Only "/" names the home page, so it has one address.
  if (pathname === "/home" || pathname.startsWith("/home/")) return NextResponse.redirect(new URL("/", request.url), 308);
  return updateSession(request);
}

export const config = {
  // The home page, and the account pages: the API signs in with rendr's keys.
  matcher: ["/", "/home/:path*", "/oauth/authorize", "/dashboard/:path*", "/device/:path*", "/login", "/auth/:path*"],
};
