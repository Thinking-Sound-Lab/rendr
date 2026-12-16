import type { NextRequest } from "next/server";

import { updateSession } from "./lib/supabase/middleware";

// Next.js 15 calls this file middleware.ts (Next.js 16 renames it proxy.ts).
export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Only the account pages: the marketing page needs no session, and the API signs in with rendr's keys.
  matcher: ["/oauth/authorize", "/dashboard/:path*", "/device/:path*", "/login", "/auth/:path*"],
};
