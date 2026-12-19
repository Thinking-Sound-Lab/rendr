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

/**
 * The ways out of onboarding: signing out, as the dashboard's menu does, and the devices signed in to the account, which
 * can be revoked before choosing a plan.
 */
export function SignOut({ email }: { email: string }) {
  return (
    <form action={signOut} className="onboarding-signout">
      <span>Signed in as {email}.</span>
      <a href="/dashboard?tab=devices">Devices</a>
      <span aria-hidden="true">·</span>
      <button type="submit" className="link-button">
        Sign out
      </button>
    </form>
  );
}
