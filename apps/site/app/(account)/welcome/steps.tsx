import { signOut } from "../dashboard/actions.ts";
import css from "./welcome.module.css";

/** Where the person is in onboarding: one bar per step, the ones done and the current one lit. */
export function Steps({ at, of }: { at: number; of: number }) {
  return (
    <div className={css.steps}>
      <ol aria-hidden="true">{Array.from({ length: of }, (_, index) => <li key={index} data-on={index < at} />)}</ol>
      <span>Step {at} of {of}</span>
    </div>
  );
}

/** The way out of onboarding: signing out, as the dashboard's account menu does. */
export function SignOut({ email }: { email: string }) {
  return (
    <form action={signOut} className={css.signout}>
      <span>Signed in as {email}.</span>
      <button type="submit">Sign out</button>
    </form>
  );
}
