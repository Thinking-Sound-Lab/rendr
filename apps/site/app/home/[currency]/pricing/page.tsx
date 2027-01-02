import { formatPrice, GPU_CREDITS, PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import type { Metadata } from "next";

import { GpuRates, PlanCards, Table } from "../../../../components/app/plan-cards";
import { AppShell, ButtonLink, Cards, Part, Questions } from "../../../../components/app/shell";
import { IDLE_MINUTES, MAX_HOURS } from "../../../../components/facts.ts";
import { PAGE_CURRENCIES, pageCurrency } from "../../../../lib/currency.ts";
import { PAGES } from "../../../../lib/pages.ts";
import { faqNode, jsonLd, metadataFor, serviceNode } from "../../../../lib/seo.ts";
import { siteOrigin } from "../../../../lib/site.ts";
import { SKILL_PRICE } from "../../../../lib/skill-price.ts";
import css from "../../../../components/app/plan-cards.module.css";

/** Built once per currency, served at "/pricing" by `middleware.ts`, as the home page is at "/". */
export const dynamicParams = false;
export function generateStaticParams() {
  return PAGE_CURRENCIES.map(currency => ({ currency }));
}

export const metadata: Metadata = metadataFor("pricing");

const audio = [
  { figure: "5", title: "Narration", text: "Credits for each 600 characters of script." },
  { figure: "6", title: "Music", text: "Credits for each 30 seconds." },
  { figure: "1", title: "Sound effects", text: "Credit for each 5 seconds." },
  { figure: "0", title: "A clip you've made before", text: "Using the same clip again is free." },
];

const questions = [
  { q: "How many Shorts can I make in a month?", a: "Plan on about 100 credits for a 30-second Short with audio on an L4. Heavier scenes, extra takes and idle time raise that, so your agent estimates each job before it starts." },
  { q: "What does a credit pay for?", a: "GPU time and audio. An hour on an L4 takes 60 credits, and a bigger GPU takes more. Narration, music and sound effects come out of the same credits." },
  { q: "What happens when my credits run out?", a: "Your GPUs switch off. There are no overages or top-ups. Move to a bigger plan, or carry on when your plan renews." },
  { q: "Do unused credits roll over?", a: "No. Each month’s credits expire when the plan renews." },
  { q: "Am I charged while a GPU sits idle?", a: `Yes, from the moment it starts until it stops, counted by the second. An idle GPU stops by itself after ${IDLE_MINUTES} minutes, and your agent can stop it sooner.` },
  { q: "Is my Claude, ChatGPT or Cursor subscription included?", a: "No. You bring your own account with the agent. Rendr provides the GPUs, Blender and the audio." },
  { q: "Can I use Rendr without a monthly plan?", a: `You can buy all five skills for ${SKILL_PRICE}, once: 3D animation, Stickman stories and the three that edit talking-head videos. They run on your own computer, with your own voice and Blender. The price includes no credits or updates. Every plan includes the skills, their updates and any new ones we add.` },
  { q: "Can I cancel?", a: "Yes, under Billing on your dashboard. You keep the plan until the end of the month you’ve paid for." },
  { q: "Which currency will I pay in?", a: "US dollars, before tax. Customers in India pay in rupees, before GST, and get the number of credits shown with the rupee price." },
];

/** The rows the cards don't already say. */
function compared(currency: Currency): string[][] {
  const { format } = new Intl.NumberFormat("en-US");
  return [
    ["Price a month", ...PLAN_IDS.map(id => formatPrice(PRICES[currency][id].amount, currency))],
    ["Credits a month", ...PLAN_IDS.map(id => format(PRICES[currency][id].credits))],
    ["Finished Shorts, about", ...PLAN_IDS.map(id => format(PRICES[currency][id].credits / 100))],
    ["Or hours on an L4, about", ...PLAN_IDS.map(id => format(Math.floor(PRICES[currency][id].credits / GPU_CREDITS["g6.xlarge"])))],
    ["GPUs at once", ...PLAN_IDS.map(id => String(PLANS[id].gpus))],
    ["Narration, music and effects", ...PLAN_IDS.map(() => "Included")],
    ["Stickman, 3D and video editing skills, with updates", ...PLAN_IDS.map(() => "Included")],
    ["Every agent, and the rendr command", ...PLAN_IDS.map(() => "Included")],
  ];
}

export default async function Page({ params }: { params: Promise<{ currency: string }> }) {
  const currency = pageCurrency((await params).currency);
  const origin = await siteOrigin();
  return (
    <AppShell current="pricing" jsonLd={jsonLd(origin, [
      serviceNode(origin, { name: "Rendr monthly plans", type: "AI agent skills for video and cloud GPU rendering", description: PAGES.pricing.description, path: PAGES.pricing.path, offers: true }),
      faqNode(questions),
    ])}>
      <section className={css.page} aria-labelledby="page-title">
        <h1 id="page-title">Every skill, in every plan</h1>
        <p className={css.lede}>Stickman, 3D and video editing. One set of credits pays for rendering, narration, music and sound effects. Cancel anytime.</p>
        <h2 className="visually-hidden">Plans</h2>
        <PlanCards currency={currency} />
        <small>
          {currency === "INR" ? "Rupees before GST, for customers in India." : "US dollars before tax."} Plans renew monthly, and unused credits expire. There are no
          top-ups or automatic overages. The five skills on their own are {SKILL_PRICE} in US dollars before tax, paid once.
        </small>
      </section>

      <Part id="gpus" title="GPU rates" lede="Counted by the second, from the moment a machine starts until it stops."><GpuRates /></Part>
      <Part id="audio" title="Audio rates" lede="Made with ElevenLabs on Rendr’s account, so you don’t need your own. Each clip rounds up to the next unit."><Cards items={audio} /></Part>
      <Part id="compare" title="Compare plans"><Table label="Plans compared" head={["", ...PLAN_IDS.map(id => PLANS[id].name)]} rows={compared(currency)} /></Part>
      <Part id="spending" title="No surprise bills">
        <Cards items={[
          { title: "Estimate first", text: "Your agent shows you what a job should take and waits for your approval. Checking a scene and planning a film start no GPU." },
          { title: "Test a few frames", text: <>Time four frames on one machine before a long render. Later estimates use what the test measured. <a href="/blog/blender-cloud-rendering-cost">How to estimate a render</a></> },
          { title: "It stops by itself", text: `A GPU switches off after ${IDLE_MINUTES} idle minutes, after ${MAX_HOURS} hours, or when your monthly credits are spent.` },
        ]} />
      </Part>
      <Part id="skill" title={`No plan? Pay ${SKILL_PRICE} once`}
        lede="You get all five skills, to use on your own computer: 3D animation, stickman stories and talking-head editing. Plans already include them, with updates and new skills."
        action={<ButtonLink href={PAGES.skills.path}>See the skills</ButtonLink>} />
      <Questions questions={questions} title="Pricing questions" />
    </AppShell>
  );
}
