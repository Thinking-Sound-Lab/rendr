import type { SkillAccess } from "../../lib/skill.ts";
import { SKILL_DOWNLOAD, SKILL_THANKS } from "../../lib/skill-links.ts";
import { PageHead } from "./page";
import { ButtonLink } from "./shell";

export const portal = <a href="https://customer.dodopayments.com">Dodo customer portal</a>;
export const support = <a href="mailto:support@thinkingsoundlab.com">contact support</a>;

/** The same download on the return from checkout and on later sign-ins. Only pass the state, never the signed URL. */
export function SkillAccessHead({ state }: { state: Exclude<SkillAccess["state"], "none"> }) {
  if (state === "ready") {
    return (
      <PageHead title="Your Rendr skills"
        lede="Your ZIP has every skill that was on sale when you bought it. Use them on your computer without a subscription. You can sign in here again for another copy."
        actions={<>
          <ButtonLink main href={SKILL_DOWNLOAD}>Download your skills</ButtonLink>
          <ButtonLink href={`${SKILL_THANKS}#install`}>Installation instructions</ButtonLink>
        </>} />
    );
  }
  return (
    <PageHead title={state === "processing" ? "Your payment is processing" : "We couldn’t verify your download"}
      lede={<>Please check again in a minute. If you’ve paid, don’t pay again. Open the {portal} with your purchase email or {support}.</>}
      actions={<ButtonLink main href={SKILL_THANKS}>Check again</ButtonLink>} />
  );
}
