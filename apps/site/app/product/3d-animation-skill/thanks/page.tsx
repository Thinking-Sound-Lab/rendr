import type { Metadata } from "next";

import { PageHead, Paste } from "../../../../components/app/page";
import { AppShell, ButtonLink, Part } from "../../../../components/app/shell";
import { portal, SkillAccessHead, support } from "../../../../components/app/skill-access";
import { param } from "../../../../lib/next-path.ts";
import { skillPrompt } from "../../../../lib/prompt.ts";
import { skillAccess } from "../../../../lib/skill.ts";
import { BUY_CARD, BUY_SKILL, SKILL_THANKS } from "../../../../lib/skill-links.ts";
import { currentUser } from "../../../../lib/user.ts";
import { FIRST_IDEA, InstallSkill } from "../install";

/** For someone who came from a skill's Download ZIP. It opens the price, not a checkout, in case they've just paid. */
const notYet = <ButtonLink href={BUY_CARD}>Haven’t bought them yet?</ButtonLink>;

export const metadata: Metadata = { title: "Your Rendr skills · rendr", robots: { index: false }, referrer: "no-referrer" };

/** The return URL is only a hint. The signed-in account's order decides whether there's a download. */
async function Purchase({ status }: { status?: string }) {
  const user = await currentUser();
  if (!user) {
    return <PageHead title="Find your Rendr skills"
      lede={<>Sign in with the Google account you used at checkout. You can also open the {portal} from your receipt.</>}
      actions={<><ButtonLink main href={`/login?next=${SKILL_THANKS}`}>Sign in to download</ButtonLink>{notYet}</>} />;
  }
  const { state } = await skillAccess(user.id);
  if (state !== "none") return <SkillAccessHead state={state} />;
  if (status === "failed" || status === "cancelled") {
    return <PageHead title="That payment didn’t go through"
      lede={<>If your bank shows a charge, {support} before trying again.</>}
      actions={<ButtonLink main href={BUY_SKILL}>Try again</ButtonLink>} />;
  }
  return <PageHead title="We haven’t found your order yet"
    lede={<>We checked {user.email}. If you just paid, wait a minute and check again. You can also open the {portal} with your purchase email or {support}.</>}
    actions={<><ButtonLink main href={SKILL_THANKS}>Check again</ButtonLink>{notYet}</>} />;
}

export default async function ThanksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <AppShell>
      <Purchase status={param((await searchParams).status)} />
      <Part id="install" title="Install it" lede="You need Python 3 and FFmpeg on your computer, and Blender for 3D animation. All three are free, and your agent can check for them.">
        <InstallSkill />
      </Part>
      <Part id="first" title="Then make something short" lede="This one is for 3D animation. Your agent asks about the voiceover and where to run Blender. For a video that costs nothing more, choose your own voice and your own computer.">
        <Paste title="Your first prompt" value={skillPrompt(FIRST_IDEA)} main />
      </Part>
    </AppShell>
  );
}
