import { formatPrice, PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import type { Metadata } from "next";

import { Close } from "../../../components/close";
import { BY_PRICE, CHEAPEST } from "../../../components/facts";
import { Features } from "../../../components/features";
import { Footer } from "../../../components/footer";
import { Header } from "../../../components/header";
import { Hero } from "../../../components/hero";
import { HowItWorks } from "../../../components/how-it-works";
import { Prices, usd } from "../../../components/prices";
import { questions, Questions } from "../../../components/questions";
import { siteOrigin } from "../../../lib/site";
import { PAGE_CURRENCIES, pageCurrency } from "../../../lib/currency.ts";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";
const TITLE = "3D Animation for YouTube Shorts & Blender Rendering | Rendr";

/** Built once per currency, served at "/" by `middleware.ts`: rupees to visitors in India, dollars to everyone else. */
export const dynamicParams = false;
export function generateStaticParams() {
  return PAGE_CURRENCIES.map(currency => ({ currency }));
}

type Props = { params: Promise<{ currency: string }> };

function description(currency: Currency): string {
  return `Create 3D Shorts with Claude or Codex, or render Blender scenes on cloud GPUs. ${monthly ? `Plans start at ${formatPrice(PRICES[currency].creator.amount, currency)}/month and include audio.` : `GPU rates start at ${usd(CHEAPEST.usdPerHour)}/hour, billed by the second.`}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const text = description(pageCurrency((await params).currency));
  return {
    title: { absolute: TITLE },
    description: text,
    alternates: { canonical: "/" },
    openGraph: { type: "website", url: "/", siteName: "Rendr", title: TITLE, description: text },
    twitter: { card: "summary_large_image", title: TITLE, description: text },
  };
}

/** Each plan in both currencies; the rupee prices are for India only. */
const PLAN_OFFERS = (["USD", "INR"] as const).flatMap(currency => PLAN_IDS.map(id => {
  const price = (PRICES[currency][id].amount / 100).toFixed(2);
  return {
    "@type": "Offer", name: PLANS[id].name, priceCurrency: currency, price,
    priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: currency, unitCode: "MON" },
    ...(currency === "INR" && { eligibleRegion: { "@type": "Country", name: "IN" } }),
  };
}));

/** What search engines and AI answer tools read about rendr: who it is, what it sells at what price, and the FAQ. */
function structuredData(origin: string, currency: Currency): string {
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
        description: description(currency),
        provider: { "@id": `${origin}/#org` },
        areaServed: "Worldwide",
        offers: monthly ? PLAN_OFFERS : BY_PRICE.map((machine) => ({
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

export default async function Page({ params }: Props) {
  const currency = pageCurrency((await params).currency);
  const origin = await siteOrigin();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(origin, currency) }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header mcpUrl={origin + "/mcp"} />
      <main id="main" tabIndex={-1}>
        <Hero />
        <HowItWorks />
        <Features />
        <Prices currency={currency} />
        <Questions />
        <Close origin={origin} />
      </main>
      <Footer />
    </>
  );
}
