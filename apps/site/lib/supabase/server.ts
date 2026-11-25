import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { supabasePublic } from "./env";

/** Supabase as the signed-in person, from their session cookies. For server components, actions and routes. */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = supabasePublic();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // A server component can't set cookies; the middleware refreshes the session instead.
        }
      },
    },
  });
}
