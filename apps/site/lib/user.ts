import { createClient } from "./supabase/server";

export interface SignedInUser {
  id: string;
  email: string;
  /** The name provided by Google, if available. */
  name?: string;
}

/** The person signed in to the website, checked against Supabase's signing keys, or undefined. */
export async function currentUser(): Promise<SignedInUser | undefined> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return undefined;
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const name = [meta.full_name, meta.name].find((value): value is string => typeof value === "string" && value.trim() !== "");
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "", ...(name ? { name: name.trim() } : {}) };
}
