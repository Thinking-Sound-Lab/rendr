import { HEARD_FROM } from "@rendr/core/account";
import { redirect } from "next/navigation";

import { accountStore } from "../../../lib/accounts.ts";
import { param } from "../../../lib/next-path.ts";
import { ONBOARDING, onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { currentUser } from "../../../lib/user.ts";
import { AuthShell } from "../auth-shell.tsx";
import { Icon } from "../icons.tsx";
import { saveHeardFrom } from "./actions.ts";
import { SignOut, Steps } from "./steps.tsx";

export const dynamic = "force-dynamic";

/** Onboarding's first step, right after the first sign-in: where did you hear about rendr? One chip, then Continue. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${ONBOARDING.source}`);
  const step = onboardingStep(await accountStore().account(user.id));
  if (step !== "source") redirect(onboardingPath(step));
  const error = param((await searchParams).error);

  return (
    <AuthShell title="How did you hear about rendr?" above={<Steps at={1} of={2} />}>
      <p className="auth-lede">Pick one. It helps us find more creators like you.</p>
      <div className="auth-stack">
        {error === "choose" && (
          <p className="message message-bad" role="alert">
            <Icon name="alert" />
            Choose where you heard about rendr.
          </p>
        )}
        <form action={saveHeardFrom}>
          <fieldset className="chips">
            <legend className="visually-hidden">How did you hear about rendr?</legend>
            {Object.entries(HEARD_FROM).map(([id, label]) => (
              <label key={id} className="chip">
                <input type="radio" name="source" value={id} required />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <button type="submit" className="ui-button ui-button-primary ui-button-block onboarding-next">
            Continue
          </button>
        </form>
        <SignOut email={user.email} />
      </div>
    </AuthShell>
  );
}
