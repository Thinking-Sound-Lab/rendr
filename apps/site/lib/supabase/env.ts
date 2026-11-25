/** The Supabase project's address and browser-safe key. Both are public: they're in every page the browser gets. */
export function supabasePublic(): { url: string; publishableKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see apps/site/.env.example).");
  }
  return { url, publishableKey };
}

/** The secret key: full access to the database, past its row rules. Only ever read on the server. */
export function supabaseSecretKey(): string {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Set SUPABASE_SECRET_KEY (see apps/site/.env.example).");
  return key;
}
