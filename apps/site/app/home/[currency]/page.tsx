import { PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import type { Metadata } from "next";

import { Block, Faq, InkStrip, PageHero, Panel, PanelRow, Still } from "../../../components/blocks";
import { ChristmasOffer, ChristmasStrip } from "../../../components/christmas-offer";
import { Close } from "../../../components/close";
import { BLENDER, IDLE_MINUTES, MAX_HOURS } from "../../../components/facts.ts";
import { PostGrid } from "../../../components/post-card";
import { PriceSummary } from "../../../components/prices";
import { RenderPlayer } from "../../../components/render-player";
import { SHORTS } from "../../../components/renders.ts";
import { Safety } from "../../../components/safety";
import { SitePage } from "../../../components/site-page";
import { Studio } from "../../../components/studio";
import { allPosts } from "../../../lib/blog.ts";
import { PAGE_CURRENCIES, pageCurrency } from "../../../lib/currency.ts";
import { PAGES } from "../../../lib/pages.ts";
import { faqNode, fromPrice, jsonLd, pageMetadata, serviceNode } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { SKILL_OFFER, SKILL_PRICE } from "../../../lib/skill-price.ts";

const TITLE = "Run a Faceless YouTube Channel in 3D With AI | Rendr";

/** Built once per currency, served at "/" by `middleware.ts`: rupees to visitors in India, dollars to everyone else. */
export const dynamicParams = false;
export function generateStaticParams() {
  return PAGE_CURRENCIES.map(currency => ({ currency }));
}

type Props = { params: Promise<{ currency: string }> };

function description(currency: Currency): string {
  return `Give Claude or Codex a topic and get a narrated 3D video for your faceless YouTube channel. You approve each step. Plans start at ${fromPrice(currency)}/month.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata({
    path: "/", title: TITLE, description: description(pageCurrency((await params).currency)),
    image: "/opengraph-image", imageAlt: `3D Shorts made with Rendr: ${SHORTS[0].title} and ${SHORTS[1].title}`,
  });
}

const steps = [
  ["Connect", "Add Rendr to Claude or Codex with one URL, then sign in."],
  ["Pick a topic", "Ask for a script, and rewrite it until it sounds like you."],
  ["Approve", "Look at the test frames and the estimate before the full render."],
  ["Upload", "Get a finished vertical 3D video, and post it to your channel."],
] as const;

/** What makes one video into a channel. */
const series = [
  ["The same cast in every episode", "Characters and sets are real 3D models in your project. They don’t change between shots, and your next video can start from them."],
  ["A narrator you choose", "Pick an ElevenLabs voice and use it for every video. Music and sound effects are included too."],
  ["Changes without starting over", "Ask for a lower camera or a different prop, and your agent renders that shot again and leaves the rest."],
  ["Stories that are yours", "YouTube doesn’t share ad money with channels that repeat one template. You choose each story and rewrite any line before it’s animated."],
] as const;

const list = new Intl.ListFormat("en", { type: "conjunction" });

function questions(currency: Currency) {
  const shorts = list.format(PLAN_IDS.map(id => `${PRICES[currency][id].credits / 100} on ${PLANS[id].name}`));
  return [
    { q: "Can I run a faceless YouTube channel with Rendr?", a: "Yes, in 3D. Your agent writes, animates and narrates each video, so you never have to be on camera. You choose the topics, approve the work and upload the finished MP4 yourself." },
    { q: "Do I need to know Blender or animation?", a: "No. You describe the video in plain language, and your agent builds it in Blender in the cloud. There’s nothing to install on your computer." },
    { q: "How many videos can I make in a month?", a: `About ${shorts}, if each is a 30-second Short with audio on an L4 GPU. Heavier scenes and extra takes use more credits, so your agent estimates each video first.` },
    { q: "Will YouTube pay for videos made with AI?", a: "It can. YouTube allows AI tools, but a channel that repeats one template or storyline can’t earn ad money, and YouTube reviews every channel first. Rendr can’t promise approval, views or income." },
    { q: "How do I connect Claude or Codex?", a: "Copy the MCP URL from your Rendr dashboard, add it to your agent’s MCP settings and approve the connection. You’ll need your own Claude or Codex account." },
    { q: "Do I need an ElevenLabs account?", a: "No. Rendr provides ElevenLabs narration, music and effects using your monthly credits." },
    { q: "How do I control costs?", a: `Ask for an estimate and approve a test frame first. GPUs bill from startup to shutdown and stop after ${IDLE_MINUTES} idle minutes or ${MAX_HOURS} hours total.` },
    { q: "Can I render a .blend file I already have?", a: `Yes. Use the local setup on your dashboard. Rendr uses Blender on your computer to check and pack the files, then renders them in Blender ${BLENDER} in the cloud. Unreal Engine is coming soon.` },
    { q: "Who can access my projects?", a: "Your files stay in your Rendr account. Connected agents can read and change your projects. Revoke access under Dashboard → Devices." },
  ];
}

export default async function Page({ params }: Props) {
  const currency = pageCurrency((await params).currency);
  const origin = await siteOrigin();
  const asked = questions(currency);
  const guides = allPosts().filter(post => post.related === PAGES.faceless.path).slice(0, 3);
  return (
    <SitePage strip={<ChristmasStrip price={SKILL_PRICE} {...SKILL_OFFER} href={PAGES.skill.path} />} jsonLd={jsonLd(origin, [
      serviceNode(origin, { name: "Rendr for faceless YouTube channels in 3D", type: "AI 3D video production", description: description(currency), path: "/", offers: true }),
      faqNode(asked),
    ])}>
      <section className="hero" aria-labelledby="page-title">
        <PageHero title="Run a faceless YouTube channel in 3D"
          lede="Give Claude or Codex a topic. It writes the script, animates every scene and adds a narrator. You approve each step, and you never go on camera."
          actions={<><a className="btn btn-ink" href="/dashboard">Get started</a><a className="btn" href={PAGES.pricing.path}>See pricing</a></>} />
        <dl className="wrap runs-on">
          <div><dt>Works with</dt> <dd>Claude</dd> <dd>Codex</dd></div>
          <div><dt>Includes</dt> <dd>Blender</dd> <dd>NVIDIA GPUs</dd> <dd>ElevenLabs</dd></div>
        </dl>
        <div className="wrap"><Studio estimate="A 30-second Short with audio on an L4 takes about 100 credits." /></div>
      </section>

      <Block id="make" title="What will your 3D channel be about?" sticker="film"
        lede="Choose something a camera can’t film. These stills are from 3D videos made with Rendr."
        action={<a className="btn" href="/blog/faceless-youtube-channel-ideas">See 20 channel ideas</a>}>
        <div className="panels">
          <PanelRow>
            <Panel art={<Still tall src={SHORTS[0].poster} alt="A woman in a leather jacket at a doorway, from Behind the Mirror" ink="/art/station.webp" />} title="Stories">
              Characters, sets and a narrator, cut together as a vertical film.
            </Panel>
            <Panel art={<Still tall src={SHORTS[2].poster} alt="A coin held up to the slot of a red vending machine, from The Coin Test" ink="/art/burst.svg" />} title="Explainers">
              Show how something works from the inside, one close-up at a time.
            </Panel>
            <Panel art={<Still tall src={SHORTS[1].poster} alt="Two men outside a green house, from One Dollar" ink="/art/burst.svg" />} title="Comedy">
              Give a character one bad idea and 30 seconds to regret it.
            </Panel>
          </PanelRow>
        </div>
      </Block>

      <Block id="how" title="From a topic to an upload" sticker="board" lede="You decide. Your agent does the work, and checks with you before it spends anything."
        action={<a className="btn" href={PAGES.faceless.path}>See how videos are made</a>}>
        <ol className="panel-row panel-row-flip steps">
          {steps.map(([title, text], index) => (
            <li className="panel step" key={title}>
              <div className="panel-inner">
                <div className="panel-body">
                  <p className="step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</p>
                  <h3>{title}</h3> <p className="panel-text">{text}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Block>

      <Block id="series" title="Made for a whole series" sticker="pencil"
        lede="One good video is a start. These are what make the next one quicker, and recognizably yours."
        action={<a className="btn" href={`${PAGES.faceless.path}#youtube-rules`}>Read YouTube’s rules in short</a>}>
        <ol className="points">{series.map(([name, text]) => <li key={name}><h3>{name}</h3> <span>{text}</span></li>)}</ol>
      </Block>

      <Safety />

      <Block id="pricing" title="Plans by the month" sticker="coin" lede="A 30-second 3D Short with narration and music takes about 100 credits. The same credits pay for everything."
        action={<a className="btn btn-ink" href={PAGES.pricing.path}>Compare plans</a>}>
        <PriceSummary currency={currency} />
      </Block>

      <Block id="skill" title="Rather use your own computer?" sticker="pencil"
        lede={`Buy the 3D animation skill once for ${SKILL_PRICE}. It teaches Claude or Codex the same film workflow, using the Blender on your computer and your own voice.`}
        action={<a className="btn" href={PAGES.skill.path}>See the skill</a>}>{null}</Block>

      <Block id="rendering" title="Already work in Blender?" sticker="gpu"
        lede="Rendr renders your own .blend files too, on NVIDIA GPUs, while your computer stays free. Unreal Engine is coming soon."
        action={<a className="btn" href={PAGES.rendering.path}>See Blender cloud rendering</a>}>
        <RenderPlayer />
      </Block>

      <InkStrip />

      <Block id="blog" title="Guides for new 3D channels" sticker="book" action={<a className="btn" href={PAGES.blog.path}>Read the blog</a>}>
        <PostGrid posts={guides} />
      </Block>

      <Faq questions={asked} />
      <Close origin={origin} />
      <ChristmasOffer price={SKILL_PRICE} {...SKILL_OFFER} href={PAGES.skill.path} />
    </SitePage>
  );
}
