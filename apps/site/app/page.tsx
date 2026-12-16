import { PLAN_IDS, PLANS } from "@rendr/core/account";
import type { Metadata } from "next";

import { Close } from "../components/close";
import { BY_PRICE, CHEAPEST } from "../components/facts";
import { Features } from "../components/features";
import { Footer } from "../components/footer";
import { Header } from "../components/header";
import { Hero } from "../components/hero";
import { HowItWorks } from "../components/how-it-works";
import { Prices, usd } from "../components/prices";
import { questions, Questions } from "../components/questions";
import { siteOrigin } from "../lib/site";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";
const TITLE = "3D Animation for YouTube Shorts & Blender Rendering | Rendr";
const DESCRIPTION = `Create 3D Shorts with Claude or Codex, or render Blender scenes on cloud GPUs. ${monthly ? `Plans start at $${PLANS.creator.usd}/month and include audio.` : `GPU rates start at ${usd(CHEAPEST.usdPerHour)}/hour, billed by the second.`}`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "Rendr", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/** What search engines and AI answer tools read about rendr: who it is, what it sells at what price, and the FAQ. */
function structuredData(origin: string): string {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${origin}/#org`, name: "Rendr", url: `${origin}/`, logo: `${origin}/logo-512.png` },
      { "@type": "WebSite", "@id": `${origin}/#site`, name: "Rendr", url: `${origin}/`, publisher: { "@id": `${origin}/#org` } },
      {
        "@type": "Service",
        name: "Rendr 3D animation and Blender cloud rendering",
        url: origin + "/",
        serviceType: "3D animation and cloud GPU rendering",
        description: DESCRIPTION,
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
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(origin) }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header mcpUrl={origin + "/mcp"} />
      <main id="main" tabIndex={-1}>
        <Hero />
        <HowItWorks />
        <Features />
        <Prices />
        <Questions />
        <Close origin={origin} />
      </main>
      <Footer />
    </>
  );
}
