import { PLAN_IDS, PLANS } from "@rendr/core/account";
import type { Metadata } from "next";

import { AgentPrompt } from "../components/agent-prompt";
import { Close } from "../components/close";
import { Compare } from "../components/compare";
import { BLENDER, BY_PRICE, CHEAPEST } from "../components/facts";
import { Features } from "../components/features";
import { Footer } from "../components/footer";
import { Header } from "../components/header";
import { Hero } from "../components/hero";
import { HowItWorks } from "../components/how-it-works";
import { Prices, usd } from "../components/prices";
import { questions, Questions } from "../components/questions";
import { Safety } from "../components/safety";
import { Stats } from "../components/stats";
import { agentPrompt } from "../lib/prompt";
import { siteOrigin } from "../lib/site";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";
const TITLE = "Blender on cloud GPUs, run by your AI agent · rendr";
const DESCRIPTION = monthly ? "Make animated shorts or render Blender projects with your agent. Monthly GPU and audio credits from $19." : `Rent NVIDIA GPUs with Blender ready. Your AI agent builds, previews and renders your scene in the cloud, then switches off. From ${usd(CHEAPEST.usdPerHour)}/h, billed by the second.`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "rendr", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/** What search engines and AI answer tools read about rendr: who it is, what it sells at what price, and the FAQ. */
function structuredData(origin: string): string {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${origin}/#org`, name: "rendr", url: `${origin}/`, logo: `${origin}/logo-512.png` },
      { "@type": "WebSite", "@id": `${origin}/#site`, name: "rendr", url: `${origin}/`, publisher: { "@id": `${origin}/#org` } },
      {
        "@type": "Service",
        name: "rendr cloud GPUs for Blender",
        serviceType: "Cloud GPU rendering",
        description: monthly ? DESCRIPTION : `NVIDIA GPUs in the cloud with Blender ${BLENDER} installed, started and run by an AI agent, billed by the second from a prepaid balance.`,
        provider: { "@id": `${origin}/#org` },
        areaServed: "Worldwide",
        offers: monthly ? PLAN_IDS.map(id => ({
          "@type": "Offer", name: PLANS[id].name, priceCurrency: "USD", price: PLANS[id].usd,
          priceSpecification: { "@type": "UnitPriceSpecification", price: PLANS[id].usd, priceCurrency: "USD", unitCode: "MON" },
        })) : BY_PRICE.map((machine) => ({
          "@type": "Offer",
          name: `NVIDIA ${machine.gpu}, ${machine.gpuMemoryGb} GB`,
          priceCurrency: "USD",
          price: machine.usdPerHour.toFixed(2),
          priceSpecification: { "@type": "UnitPriceSpecification", price: machine.usdPerHour.toFixed(2), priceCurrency: "USD", unitCode: "HUR", unitText: "hour" },
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
      },
    ],
  };
  // Escaped so nothing in it can close the script tag.
  return JSON.stringify(graph).replace(/</g, "\\u003c");
}

export default async function Page() {
  const origin = await siteOrigin();
  const prompt = agentPrompt(origin);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(origin) }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        <Hero prompt={prompt} />
        <HowItWorks />
        <Features />
        <Compare />
        <Prices />
        {!monthly && <Stats />}
        <Safety />
        <AgentPrompt prompt={prompt} origin={origin} />
        <Questions />
        <Close prompt={prompt} />
      </main>
      <Footer />
    </>
  );
}
