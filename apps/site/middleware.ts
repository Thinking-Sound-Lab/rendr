import { NextResponse, type NextRequest } from "next/server";

import { homeRoute } from "./lib/currency.ts";
import { updateSession } from "./lib/supabase/middleware.ts";

// Next.js 15 calls this file middleware.ts (Next.js 16 renames it proxy.ts).
export async function middleware(request: NextRequest) {
  // The home and pricing pages are built once per currency (app/home/[currency]), and each visitor gets theirs at "/"
  // and "/pricing". Middleware runs before Vercel's cache, so both stay cached and no one sees dollars before rupees.
  const home = homeRoute(request.nextUrl.pathname, request.headers);
  if (home && "rewrite" in home) {
    const url = request.nextUrl.clone();
    url.pathname = home.rewrite;
    return NextResponse.rewrite(url);
  }
  if (home) return NextResponse.redirect(new URL(home.redirect, request.url), 308);
  return updateSession(request);
}

export const config = {
  // The pages with prices, and the account pages: the skill status route uses the same website session.
  matcher: ["/", "/pricing", "/home/:path*", "/oauth/authorize", "/api/skill", "/product/3d-animation-skill/thanks", "/dashboard/:path*", "/welcome/:path*", "/device/:path*", "/login", "/auth/:path*"],
};
