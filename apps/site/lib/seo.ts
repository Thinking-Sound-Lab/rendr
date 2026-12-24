import { formatPrice, PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import type { Metadata } from "next";

import { PAGES, shareImage, type PageKey } from "./pages.ts";

/** One page's head: its own title, description and address, and the same to whoever shares it. */
export function pageMetadata({ path, title, description, image, imageAlt, article }: {
  path: string;
  title: string;
  description: string;
  /** Next drops the site's share image from any page that sets openGraph, so every page names one. */
  image: string;
  imageAlt: string;
  article?: { published: string; updated: string; section: string; author: string };
}): Metadata {
  const images = [{ url: image, width: 1200, height: 630, alt: imageAlt }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path, types: { "application/atom+xml": [{ url: "/feed.xml", title: "Rendr blog" }] } },
    openGraph: {
      url: path, siteName: "Rendr", locale: "en_US", title, description, images,
      ...(article
        ? { type: "article", publishedTime: article.published, modifiedTime: article.updated, section: article.section, authors: [article.author] }
        : { type: "website" }),
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** The head of one of the pages in pages.ts. */
export function metadataFor(key: PageKey): Metadata {
  const page = PAGES[key];
  return pageMetadata({ path: page.path, title: page.title, description: page.description, image: shareImage(key), imageAlt: `${page.share.join(" ")}, Rendr` });
}

/* Structured data (schema.org), which search engines and AI answer tools read. Only ever what the page shows. */

type Node = Record<string, unknown>;
export type Question = { q: string; a: string };

/** Who rendr is and what this website is: on every page, so each one's data names the same publisher. */
function site(origin: string): Node[] {
  return [
    {
      "@type": "Organization", "@id": `${origin}/#org`, name: "Rendr", url: `${origin}/`,
      logo: { "@type": "ImageObject", url: `${origin}/logo-512.png`, width: 512, height: 512 },
      parentOrganization: { "@type": "Organization", name: "Thinking Sound Lab" },
    },
    { "@type": "WebSite", "@id": `${origin}/#site`, name: "Rendr", url: `${origin}/`, inLanguage: "en", publisher: { "@id": `${origin}/#org` } },
  ];
}

/** A page's data, ready for a script tag: escaped so nothing in it can close the tag. */
export function jsonLd(origin: string, nodes: Node[]): string {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...site(origin), ...nodes] }).replace(/</g, "\\u003c");
}

/** Where a page is on the site, the same trail its breadcrumbs show. */
export function breadcrumbNode(origin: string, trail: readonly { name: string; path: string }[]): Node {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...trail].map(({ name, path }, index) => ({
      "@type": "ListItem", position: index + 1, name, item: origin + path,
    })),
  };
}

export function faqNode(questions: readonly Question[]): Node {
  return { "@type": "FAQPage", mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
}

/** Each plan in both currencies; the rupee prices are for India only. */
function planOffers(origin: string): Node[] {
  return (["USD", "INR"] as const).flatMap(currency => PLAN_IDS.map(id => {
    const price = (PRICES[currency][id].amount / 100).toFixed(2);
    return {
      "@type": "Offer", name: PLANS[id].name, url: `${origin}/pricing`, priceCurrency: currency, price,
      priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: currency, unitCode: "MON" },
      ...(currency === "INR" && { eligibleRegion: { "@type": "Country", name: "IN" } }),
    };
  }));
}

/** What rendr sells. With `offers`, its plans too, on the pages that show them. */
export function serviceNode(origin: string, { name, type, description, path, offers = false }: {
  name: string; type: string; description: string; path: string; offers?: boolean;
}): Node {
  return {
    "@type": "Service", name, serviceType: type, description, url: origin + path,
    provider: { "@id": `${origin}/#org` }, areaServed: "Worldwide",
    ...(offers && { offers: planOffers(origin) }),
  };
}

/** Something sold once, at one price in dollars. */
export function productNode(origin: string, { name, description, path, image, cents }: {
  name: string; description: string; path: string; image: string; cents: number;
}): Node {
  return {
    "@type": "Product", name, description, url: origin + path, image: [origin + image], brand: { "@id": `${origin}/#org` },
    offers: { "@type": "Offer", url: origin + path, priceCurrency: "USD", price: (cents / 100).toFixed(2), availability: "https://schema.org/InStock" },
  };
}

/** A film on a page, so search can list it as a video. */
export function videoNode(origin: string, film: { title: string; about: string; poster: string; video: string; seconds: number; uploaded: string }): Node {
  return {
    "@type": "VideoObject", name: `${film.title}, a 3D Short made with Rendr`, description: film.about,
    thumbnailUrl: [origin + film.poster], contentUrl: origin + film.video,
    uploadDate: film.uploaded, duration: `PT${film.seconds}S`, publisher: { "@id": `${origin}/#org` },
  };
}

/** The lowest monthly price, as the home page says it. */
export function fromPrice(currency: Currency): string {
  return formatPrice(PRICES[currency].creator.amount, currency);
}
