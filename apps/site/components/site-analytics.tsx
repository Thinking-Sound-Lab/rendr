"use client";

import { Analytics } from "@vercel/analytics/next";

import { pageOnly } from "../lib/analytics.ts";

export function SiteAnalytics() {
  return <Analytics beforeSend={pageOnly} />;
}
