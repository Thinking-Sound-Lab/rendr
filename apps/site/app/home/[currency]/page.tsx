import { PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import type { Metadata } from "next";

import { Library } from "../../../components/app/library";
import { McpHero } from "../../../components/app/mcp";
import { PricesInShort } from "../../../components/app/plan-cards";
import { AppShell, ButtonLink, Part, Questions } from "../../../components/app/shell";
import { BLENDER, IDLE_MINUTES, MAX_HOURS } from "../../../components/facts.ts";
import { PAGE_CURRENCIES, pageCurrency } from "../../../lib/currency.ts";
import { PAGES } from "../../../lib/pages.ts";
import { faqNode, fromPrice, jsonLd, pageMetadata, serviceNode } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { SKILL_PRICE } from "../../../lib/skill-price.ts";

const TITLE = "Agent Skills for Stickman, 3D and Video Editing | Rendr";

/** Built once per currency, served at "/" by `middleware.ts`: rupees to visitors in India, dollars to everyone else. */
export const dynamicParams = false;
export function generateStaticParams() {
  return PAGE_CURRENCIES.map(currency => ({ currency }));
}

type Props = { params: Promise<{ currency: string }> };

function description(currency: Currency): string {
  return `Skills that teach your AI agent to make stickman stories and 3D films, and to edit your talking-head videos. Every plan has them all. From ${fromPrice(currency)}/month.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata({
    path: "/", title: TITLE, description: description(pageCurrency((await params).currency)),
    image: "/opengraph-image", imageAlt: "A stickman story and an edited talking-head reel, made with Rendr’s skills",
  });
}

const list = new Intl.ListFormat("en", { type: "conjunction" });

function questions(currency: Currency) {
  const shorts = list.format(PLAN_IDS.map(id => `${PRICES[currency][id].credits / 100} on ${PLANS[id].name}`));
  return [
    { q: "What is an agent skill?", a: "A folder of instructions, craft guides and tested tools that your AI agent reads before it starts. A Rendr skill takes it through a video the way a small studio works, one step at a time, and has it show you the work." },
    { q: "Which skills do I get?", a: `Every plan includes all six, with their updates and any new ones we add: Stickman stories, 3D animation, Blender cloud rendering, and three that edit talking-head videos. The two animation skills are also sold together for ${SKILL_PRICE} once, to use on your own computer.` },
    { q: "What do the video editing skills edit?", a: "A video you filmed of yourself talking. Cobalt Reels makes tutorials with a demo above you, Crimson Studio Reels gives you a dark studio look, and Cutalike follows the style of a reel you like. They don’t make animation or invent footage of you." },
    { q: "Do I need to know Blender or video editing?", a: "No. You describe what you want in plain language, and your agent does the work. 3D films are built in the cloud, with nothing to install." },
    { q: "Which agents can I use?", a: "For 3D films, Claude, ChatGPT and Cursor, which is now called Grok Build. ChatGPT works on Business, Enterprise and Edu plans, which allow custom MCP servers. Stickman stories and the editing skills work on files on your Mac or Linux computer, so they need an agent that runs commands there, like Claude or Codex." },
    { q: "Can I run a faceless YouTube channel with Rendr?", a: "Yes, with stickman stories or 3D films. Your agent writes, animates and narrates each video, so you never have to be on camera. You choose the topics, approve the work and upload the finished MP4 yourself." },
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
      serviceNode(origin, { name: "Rendr, agent skills for video", type: "AI agent skills for stickman, 3D and edited videos", description: description(currency), path: "/", offers: true }),
      faqNode(asked),
    ])}>
      <Library title="Agent Skills for Video" lede="Skills that teach your AI agent to make stickman stories and 3D films, and to edit the videos you film. Pick what you want to make." />
      <McpHero url={`${origin}/mcp`} below>
        Connect once and give your agent a topic. It writes the script, animates every scene in Blender and adds a narrator,
        and you approve each step.
      </McpHero>
      <Part id="pricing" title="What it costs" lede="A 30-second Short with narration and music takes about 100 credits. The same credits pay for GPU time, by the second."
        action={<ButtonLink href={PAGES.pricing.path}>Compare plans</ButtonLink>}>
        <PricesInShort currency={currency} />
      </Part>
      <Questions questions={asked} />
    </AppShell>
  );
}
