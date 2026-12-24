import type { Metadata } from "next";

import { Block, PageHero, Window } from "../../../../components/blocks";
import { CopyButton } from "../../../../components/copy-button";
import { SitePage } from "../../../../components/site-page";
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
      <SitePage current="product" className="skill-thanks">
        <PageHero sticker="coin" title="That payment didn’t go through" lede={<>You haven’t bought the skill yet. Try again, or write to {support} if your bank says otherwise.</>}
          actions={<a className="btn btn-ink" href={BUY_SKILL}>Try again</a>} />
      </SitePage>
    );
  }
  const paid = status === "succeeded";
  return (
    <SitePage current="product" className="skill-thanks">
      <PageHero sticker="film" title={paid ? "Check your email" : "Your payment is processing"}
        lede={paid
          ? <>Thank you. Dodo Payments is sending your download link to the email you signed in with. If it isn’t there in a few minutes, look in spam, then write to {support}.</>
          : <>Some payments take a while to clear. Dodo Payments emails your download link once yours does. Questions? Write to {support}.</>} />
      <Block id="install" title="Install it" sticker="plug" lede="You need Blender, Python 3 and FFmpeg on your computer. All three are free, and your agent can check for them.">
        <InstallSkill />
      </Block>
      <Block id="first" title="Then make something short" sticker="pencil" lede="Your agent asks about the voiceover and where to run Blender. For a video that costs nothing more, choose your own voice and your own computer.">
        <Window title="Your first prompt" foot={<CopyButton value={skillPrompt(FIRST_IDEA)} text="Copy prompt" className="btn btn-small" />}>{skillPrompt(FIRST_IDEA)}</Window>
      </Block>
    </SitePage>
  );
}
