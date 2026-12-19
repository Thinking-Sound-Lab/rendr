import { signOut } from "../dashboard/actions.ts";

/** Where the person is in onboarding: one bar per step, the ones done and the current one lit. */
export function Steps({ at, of }: { at: number; of: number }) {
  return (
    <div className="onboarding-steps">
      <ol aria-hidden="true">
        {Array.from({ length: of }, (_, index) => (
          <li key={index} data-on={index < at} />
        ))}
      </ol>
      <span>
        Step {at} of {of}
      </span>
    </div>
  );
}

/** The way out of onboarding: signing out, as the dashboard's menu does. */
export function SignOut({ email }: { email: string }) {
  return (
    <form action={signOut} className="onboarding-signout">
      <span>Signed in as {email}.</span>
      <button type="submit" className="link-button">
        Sign out
      </button>
    </form>
  );
}
