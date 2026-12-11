import { ApiKeys, DeviceLogins, SupabaseAccountStore, type AccountServices } from "@rendr/core/account";

import { createAdminClient } from "./supabase/admin";

/** rendr's accounts and money, on Supabase with the secret key. */
export function accountStore(): SupabaseAccountStore {
  return new SupabaseAccountStore(createAdminClient());
}

/** The account services, on Supabase. Made per request: nothing is shared between requests. */
export function accountServices(): AccountServices & { store: SupabaseAccountStore } {
  const store = accountStore();
  const keys = new ApiKeys({ store });
  return { store, keys, logins: new DeviceLogins({ store, keys }) };
}
