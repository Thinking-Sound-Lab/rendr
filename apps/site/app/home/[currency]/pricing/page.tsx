import type { Metadata } from "next";

import { Block, Faq, PageHero, Panel, PanelRow } from "../../../../components/blocks";
import { Close } from "../../../../components/close";
import { IDLE_MINUTES, MAX_HOURS } from "../../../../components/facts.ts";
import { Plans } from "../../../../components/plans";
import { ComparePlans, GpuTable } from "../../../../components/prices";
import { Breadcrumbs, SitePage } from "../../../../components/site-page";
import { PAGE_CURRENCIES, pageCurrency } from "../../../../lib/currency.ts";
import { PAGES } from "../../../../lib/pages.ts";
import { breadcrumbNode, faqNode, jsonLd, metadataFor, serviceNode } from "../../../../lib/seo.ts";
import { siteOrigin } from "../../../../lib/site.ts";
import { SKILL_PRICE } from "../../../../lib/skill-price.ts";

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
  { q: "Is my Claude or Codex subscription included?", a: "No. You bring your own Claude or Codex account. Rendr provides the GPUs, Blender and the audio." },
  { q: "Can I use Rendr without a monthly plan?", a: `You can buy the 3D animation skill once for ${SKILL_PRICE}. It makes videos with the Blender on your own computer and your own voice. It includes no credits or updates. Every plan includes the skill, its updates and any new skills we add.` },
  { q: "Can I cancel?", a: "Yes, under Billing on your dashboard. You keep the plan until the end of the month you’ve paid for." },
  { q: "Which currency will I pay in?", a: "US dollars, before tax. Customers in India pay in rupees, before GST, and get the number of credits shown with the rupee price." },
];

export default async function Page({ params }: { params: Promise<{ currency: string }> }) {
  const currency = pageCurrency((await params).currency);
  const origin = await siteOrigin();
  const trail = [PAGES.pricing];
  return (
    <SitePage current="pricing" jsonLd={jsonLd(origin, [
      breadcrumbNode(origin, trail),
      serviceNode(origin, { name: "Rendr monthly plans", type: "3D video production and cloud GPU rendering", description: PAGES.pricing.description, path: PAGES.pricing.path, offers: true }),
      faqNode(questions),
    ])}>
      <PageHero centered sticker="coin" title="Simple monthly pricing" lede="Pick a plan by how many 3D videos you want to make. One set of credits pays for rendering, narration, music and sound effects.">
        <Breadcrumbs trail={trail} />
      </PageHero>
      <section className="wrap plans-section" aria-labelledby="plans">
        <h2 className="visually-hidden" id="plans">Plans</h2>
        <Plans currency={currency} />
      </section>

      <Block id="gpus" title="GPU rates" sticker="gpu" lede="Counted by the second, from the moment a machine starts until it stops.">
        <GpuTable />
      </Block>

      <Block id="audio" title="Audio rates" sticker="film" lede="Made with ElevenLabs on Rendr’s account, so you don’t need your own. Each clip rounds up to the next unit.">
        <div className="panel-row">
          {audio.map(item => (
            <article className="panel stat" key={item.title}>
              <div className="panel-inner"><div className="panel-body"><p className="stat-figure">{item.figure}</p> <h3>{item.title}</h3> <p className="panel-text">{item.text}</p></div></div>
            </article>
          ))}
        </div>
      </Block>

      <Block id="compare" title="Compare plans" sticker="board"><ComparePlans currency={currency} /></Block>

      <Block id="spending" title="No surprise bills" sticker="shield">
        <div className="panels">
          <PanelRow>
            <Panel title="Estimate first">Your agent shows you what a job should take and waits for your approval. Checking a scene and planning a film start no GPU.</Panel>
            <Panel title="Test a few frames">
              Time four frames on one machine before a long render. Later estimates use what the test measured. <a href="/blog/blender-cloud-rendering-cost">How to estimate a render</a>
            </Panel>
            <Panel title="It stops by itself">A GPU switches off after {IDLE_MINUTES} idle minutes, after {MAX_HOURS} hours, or when your monthly credits are spent.</Panel>
          </PanelRow>
        </div>
      </Block>

      <Block id="skill" title={`No plan? Pay ${SKILL_PRICE} once`} sticker="pencil"
        lede="The 3D animation skill teaches Claude or Codex to make videos with the Blender on your own computer. Plans already include it, with updates and new skills."
        action={<a className="btn" href={PAGES.skill.path}>See the skill</a>}>{null}</Block>

      <Faq questions={questions} title="Pricing questions" />
      <Close origin={origin} title="Start with one short video">Connect Rendr to your agent, ask for a script and an estimate, and approve one test frame before you commit to the rest.</Close>
    </SitePage>
  );
}
