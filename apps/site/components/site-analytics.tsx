"use client";

import { Analytics, type BeforeSend } from "@vercel/analytics/next";

// Sign-in and checkout links carry private values in the query string.
const pageOnly: BeforeSend = (event) => {
  const { origin, pathname } = new URL(event.url);
  return { ...event, url: origin + pathname };
};

export function SiteAnalytics() {
  return <Analytics beforeSend={pageOnly} />;
}
