import { HEARD_FROM } from "@rendr/core/account";
import { redirect } from "next/navigation";

import { Message } from "../../../components/app/shell";
import { accountStore } from "../../../lib/accounts.ts";
import { param } from "../../../lib/next-path.ts";
import { endsAtSignIn, ONBOARDING, onboardingNext, onboardingStep } from "../../../lib/onboarding.ts";
import { currentUser } from "../../../lib/user.ts";
import { AuthShell, PRIMARY } from "../auth-shell.tsx";
import { saveHeardFrom } from "./actions.ts";
import { SignOut, Steps } from "./steps.tsx";
import css from "./welcome.module.css";

export const dynamic = "force-dynamic";

/**
 * Onboarding's first step, right after the first sign-in: where did you hear about rendr? One chip, then Continue. A
 * sign-in being approved (`/device`, `/oauth/authorize`) sends people here first, with its address as `next`.
 */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.source}`);
  const query = await searchParams;
  const account = await accountStore().account(user.id);
  if (onboardingStep(account) !== "source") redirect(onboardingNext(account, query));
  const error = param(query.error);
  const next = param(query.next);
  const buying = param(query.buy) === "skill";

  return (
    <AuthShell title="How did you hear about rendr?" above={<Steps at={1} of={2} />} lede={
      <>
        {endsAtSignIn(next) && "Two quick steps, then you'll approve your sign-in. "}
        {buying && "Two quick steps, then you'll pay for the skills. "}Pick one. It helps us find more creators like
        you.
      </>
    }>
      {error === "choose" && <Message tone="bad">Choose where you heard about rendr.</Message>}
      <form action={saveHeardFrom}>
        {next && <input type="hidden" name="next" value={next} />}
        {buying && <input type="hidden" name="buy" value="skill" />}
        <fieldset className={css.chips}>
          <legend className="visually-hidden">How did you hear about rendr?</legend>
          {Object.entries(HEARD_FROM).map(([id, label]) => (
            <label key={id}>
              <input type="radio" name="source" value={id} required />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <button type="submit" className={PRIMARY}>Continue</button>
      </form>
      <SignOut email={user.email} />
    </AuthShell>
  );
}
