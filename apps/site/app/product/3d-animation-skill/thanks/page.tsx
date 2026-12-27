import type { Metadata } from "next";

import { PageHead, Paste } from "../../../../components/app/page";
import { AppShell, ButtonLink, Part } from "../../../../components/app/shell";
import { param } from "../../../../lib/next-path.ts";
import { BUY_SKILL } from "../../../../lib/onboarding.ts";
import { skillPrompt } from "../../../../lib/prompt.ts";
import { FIRST_IDEA, InstallSkill } from "../install";

export const metadata: Metadata = { title: "Your 3D animation skill · rendr", robots: { index: false }, referrer: "no-referrer" };

const support = <a href="mailto:support@thinkingsoundlab.com">support@thinkingsoundlab.com</a>;

/**
 * Where Dodo's checkout sends a buyer back to. It only says what happens next, from the `status` in the address: Dodo
 * itself emails the download, and only for a payment that went through.
 */
export default async function ThanksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const status = param((await searchParams).status);
  if (status === "failed" || status === "cancelled") {
    return (
      <AppShell>
        <PageHead title="That payment didn’t go through" lede={<>You haven’t bought the skill yet. Try again, or write to {support} if your bank says otherwise.</>}
          actions={<ButtonLink main href={BUY_SKILL}>Try again</ButtonLink>} />
      </AppShell>
    );
  }
  const paid = status === "succeeded";
  return (
    <AppShell>
      <PageHead title={paid ? "Check your email" : "Your payment is processing"}
        lede={paid
          ? <>Thank you. Dodo Payments is sending your download link to the email you signed in with. If it isn’t there in a few minutes, look in spam, then write to {support}.</>
          : <>Some payments take a while to clear. Dodo Payments emails your download link once yours does. Questions? Write to {support}.</>} />
      <Part id="install" title="Install it" lede="You need Blender, Python 3 and FFmpeg on your computer. All three are free, and your agent can check for them.">
        <InstallSkill />
      </Part>
      <Part id="first" title="Then make something short" lede="Your agent asks about the voiceover and where to run Blender. For a video that costs nothing more, choose your own voice and your own computer.">
        <Paste title="Your first prompt" value={skillPrompt(FIRST_IDEA)} main />
      </Part>
    </AppShell>
  );
}
