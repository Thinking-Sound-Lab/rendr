/**
 * Whether these browser cookies look signed in, going by the name Supabase gives its session's. The public pages are built
 * ahead, the same for everyone, so they ask this in the browser to offer the dashboard in place of signing in. It's only a
 * hint: the dashboard checks the session itself. Starting a sign-in leaves a "…-auth-token-code-verifier", which isn't one.
 */
export function looksSignedIn(cookies: string): boolean {
  return /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=[^;]/.test(cookies);
}
