import { createClient } from "./supabase/server";

export interface SignedInUser {
  id: string;
  email: string;
}

/** The person signed in to the website, checked against Supabase's signing keys, or undefined. */
export async function currentUser(): Promise<SignedInUser | undefined> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return undefined;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
}
