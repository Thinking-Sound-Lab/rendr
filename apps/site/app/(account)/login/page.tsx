import { param, safeNext } from "../../../lib/next-path";
import { AuthShell } from "../auth-shell";
import { Icon } from "../icons";
import { signInWithGoogle } from "./actions";

function GoogleLogo() {
  return (
    <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
      <path fill="#4285F4" d="M15.7 8.2c0-.6-.1-1.1-.2-1.6H8v3h4.3a3.7 3.7 0 0 1-1.6 2.4v2h2.6c1.5-1.4 2.4-3.5 2.4-5.8Z" />
      <path fill="#34A853" d="M8 16c2.2 0 4-.7 5.3-2l-2.6-2c-.7.5-1.6.8-2.7.8-2.1 0-3.9-1.4-4.5-3.3H.8v2.1A8 8 0 0 0 8 16Z" />
      <path fill="#FBBC05" d="M3.5 9.5a4.8 4.8 0 0 1 0-3V4.4H.8a8 8 0 0 0 0 7.2l2.7-2.1Z" />
      <path fill="#EA4335" d="M8 3.2c1.2 0 2.3.4 3.1 1.2l2.3-2.3A8 8 0 0 0 .8 4.4l2.7 2.1C4.1 4.6 5.9 3.2 8 3.2Z" />
    </svg>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const next = safeNext(param(query.next));
  const error = param(query.error);
  const forDevice = next.startsWith("/device");

  return (
    <AuthShell title="Sign in to rendr">
      <p className="auth-lede">
        {forDevice ? "Sign in to approve the rendr command that asked to sign in." : "Use Google to sign in or create your account."}
      </p>
      <div className="auth-stack">
        {error === "google" && (
          <p className="message message-bad" role="alert">
            <Icon name="alert" />
            Google sign-in failed. Try again in this browser.
          </p>
        )}
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="ui-button ui-button-block google-sign-in">
            <GoogleLogo />
            Continue with Google
          </button>
        </form>
        <p className="auth-foot">
          By continuing, you agree to rendr&apos;s <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
        </p>
      </div>
    </AuthShell>
  );
}
