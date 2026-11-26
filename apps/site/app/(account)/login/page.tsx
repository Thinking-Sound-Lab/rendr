import { param, safeNext } from "../../../lib/next-path";
import { signInWithEmail, signInWithGoogle } from "./actions";

const PROBLEMS: Record<string, string> = {
  email: "Enter your email address.",
  send: "The sign-in email couldn't be sent. Wait a minute and try again.",
  google: "Google sign-in couldn't start. Try again, or use your email.",
  link: "That sign-in link didn't work: it may have expired, or been opened in another browser. Ask for a new one here.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const next = safeNext(param(query.next));
  const sent = param(query.sent);
  const error = param(query.error);
  const forDevice = next.startsWith("/device");
  const problem = error ? PROBLEMS[error] : undefined;

  return (
    <section className="account-card">
      <h1>sign in to rendr</h1>
      <p className="note">
        {forDevice ? "Sign in to approve the rendr command that asked to sign in." : "Sign in to set up your agent and see your balance."}
      </p>
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {sent ? (
        <p className="form-status" role="status">
          Check your email for a sign-in link, and open it in this browser.
        </p>
      ) : (
        <>
          <form action={signInWithEmail} className="form">
            <input type="hidden" name="next" value={next} />
            <label className="field">
              <span>email</span>
              <input type="email" name="email" required autoComplete="email" placeholder="you@example.com" />
            </label>
            <button type="submit" className="button">
              email me a sign-in link
            </button>
          </form>
          {process.env.RENDR_GOOGLE_SIGN_IN === "on" && (
            <form action={signInWithGoogle} className="form">
              <input type="hidden" name="next" value={next} />
              <button type="submit" className="button button-quiet">
                continue with Google
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
