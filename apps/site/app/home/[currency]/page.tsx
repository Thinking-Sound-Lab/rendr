import { PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import type { Metadata } from "next";

import { Library } from "../../../components/app/library";
import { McpHero } from "../../../components/app/mcp";
import { PricesInShort } from "../../../components/app/plan-cards";
import { AppShell, ButtonLink, Part, Questions } from "../../../components/app/shell";
import { BLENDER, IDLE_MINUTES, MAX_HOURS } from "../../../components/facts.ts";
import { SHORTS } from "../../../components/renders.ts";
import { PAGE_CURRENCIES, pageCurrency } from "../../../lib/currency.ts";
import { PAGES } from "../../../lib/pages.ts";
import { faqNode, fromPrice, jsonLd, pageMetadata, serviceNode } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { SKILL_PRICE } from "../../../lib/skill-price.ts";

const TITLE = "Agent Skills for 3D Videos in Claude and ChatGPT | Rendr";

/** Built once per currency, served at "/" by `middleware.ts`: rupees to visitors in India, dollars to everyone else. */
export const dynamicParams = false;
export function generateStaticParams() {
  return PAGE_CURRENCIES.map(currency => ({ currency }));
}

type Props = { params: Promise<{ currency: string }> };

function description(currency: Currency): string {
  return `Skills that teach Claude, ChatGPT and Cursor to make finished 3D videos. Every plan has them all, with voiceover, music and cloud GPUs. From ${fromPrice(currency)}/month.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata({
    path: "/", title: TITLE, description: description(pageCurrency((await params).currency)),
    image: "/opengraph-image", imageAlt: `3D Shorts made with Rendr: ${SHORTS[0].title} and ${SHORTS[1].title}`,
  });
}

const list = new Intl.ListFormat("en", { type: "conjunction" });

function questions(currency: Currency) {
  const shorts = list.format(PLAN_IDS.map(id => `${PRICES[currency][id].credits / 100} on ${PLANS[id].name}`));
  return [
    { q: "What is an agent skill?", a: "A folder of instructions, craft guides and tested tools that your AI agent reads before it starts. A Rendr skill takes it through a film the way a small studio works, from the script to the final edit, and has it show you each step." },
    { q: "Which skills do I get?", a: `Every plan includes all of them, with their updates and any new ones we add. The two animation skills are also sold together for ${SKILL_PRICE} once, to use on your own computer. Video editing skills are next, and there’s no date for them yet.` },
    { q: "Do I need to know Blender or animation?", a: "No. You describe the video in plain language, and your agent builds it in Blender in the cloud. There’s nothing to install on your computer." },
    { q: "Which agents can I use?", a: "Claude, ChatGPT and Cursor, which is now called Grok Build. ChatGPT works on Business, Enterprise and Edu plans, which allow custom MCP servers. You bring your own account with the agent." },
    { q: "Can I run a faceless YouTube channel with Rendr?", a: "Yes, in 3D. Your agent writes, animates and narrates each video, so you never have to be on camera. You choose the topics, approve the work and upload the finished MP4 yourself." },
    { q: "How many videos can I make in a month?", a: `About ${shorts}, if each is a 30-second Short with audio on an L4 GPU. Heavier scenes and extra takes use more credits, so your agent estimates each video first.` },
    { q: "Will YouTube pay for videos made with AI?", a: "It can. YouTube allows AI tools, but a channel that repeats one template or storyline can’t earn ad money, and YouTube reviews every channel first. Rendr can’t promise approval, views or income." },
    { q: "Do I need an ElevenLabs account?", a: "No. Rendr provides ElevenLabs narration, music and effects using your monthly credits." },
    { q: "How do I control costs?", a: `Ask for an estimate and approve a test frame first. GPUs bill from startup to shutdown and stop after ${IDLE_MINUTES} idle minutes or ${MAX_HOURS} hours total. There are no automatic overages.` },
    { q: "Can I render a .blend file I already have?", a: `Yes. Set up the rendr command under GPU on your dashboard. Rendr uses Blender on your computer to check and pack the files, then renders them in Blender ${BLENDER} in the cloud. Unreal Engine is coming soon.` },
    { q: "Who can access my projects?", a: "Your files stay in your Rendr account. Connected agents can read and change your projects. Revoke access under Dashboard → Devices." },
  ];
}

export default async function Page({ params }: Props) {
  const currency = pageCurrency((await params).currency);
  const origin = await siteOrigin();
  const asked = questions(currency);
  return (
    <AppShell current="skills" jsonLd={jsonLd(origin, [
      serviceNode(origin, { name: "Rendr, agent skills for 3D videos", type: "AI agent skills for 3D video production", description: description(currency), path: "/", offers: true }),
      faqNode(asked),
    ])}>
      <Library title="Agent Skills for 3D Video" lede="Skills that teach Claude, ChatGPT and Cursor to make finished 3D films. Open a film to watch it and copy its prompt." />
      <McpHero url={`${origin}/mcp`} below>
        Give your agent a topic for your faceless YouTube channel. It writes the script, animates every scene in Blender
        and adds a narrator. You approve each step.
      </McpHero>
      <Part id="pricing" title="What it costs" lede="A 30-second Short with narration and music takes about 100 credits. The same credits pay for GPU time, by the second."
        action={<ButtonLink href={PAGES.pricing.path}>Compare plans</ButtonLink>}>
        <PricesInShort currency={currency} />
      </Part>
      <Questions questions={asked} />
    </AppShell>
  );
}
