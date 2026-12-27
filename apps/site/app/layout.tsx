import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { LoopSwitch } from "../components/app/loop";
import { SiteAnalytics } from "../components/site-analytics";
import { siteOrigin } from "../lib/site.ts";
import "./globals.css";

/*
 * Fonts from the fontsource packages' files, through next/font: preloaded, and with fallbacks sized to match, so the
 * big headline doesn't jump when its font arrives. globals.css reads them as --font-sans and --font-mono.
 */
const sans = localFont({
  src: "../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-sans",
});
const mono = localFont({
  src: "../node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-mono",
});

export async function generateMetadata(): Promise<Metadata> {
  return {
    // Links in metadata (the share image, canonical) are made absolute with the site's own address, never the request's.
    metadataBase: new URL(await siteOrigin()),
    // Device approval links can contain a sign-in code. Keep it out of referrers.
    referrer: "strict-origin",
    title: "Rendr · Make 3D videos in Claude, ChatGPT and Cursor",
    description: "Connect Rendr to your AI agent, give it a topic and get a narrated 3D video for your faceless YouTube channel.",
    // Google Search Console's ownership check: <meta name="google-site-verification" content="…">.
    verification: { google: "f7sQfI1jwQae2bBIVaZn9AhEmKfjKB1u36m4-INOWHQ" },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        {children}
        <LoopSwitch />
        {/* PostHog's project key (phc_…) only sends events, so the browser may have it. */}
        <SiteAnalytics apiKey={process.env.POSTHOG_API_KEY || undefined} />
      </body>
    </html>
  );
}
