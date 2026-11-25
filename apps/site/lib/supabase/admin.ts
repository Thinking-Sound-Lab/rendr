import { createClient } from "@supabase/supabase-js";

import { supabasePublic, supabaseSecretKey } from "./env";

/**
 * Supabase with the secret key, for rendr's own tables, which only the server reaches (see
 * supabase/migrations). Never import this into a client component.
 */
export function createAdminClient() {
  return createClient(supabasePublic().url, supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
