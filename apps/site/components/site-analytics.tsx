"use client";

import { useEffect } from "react";

import { pageOnly } from "../lib/analytics.ts";

/*
 * Website visits to PostHog: page views and page leaves only, through the site's own /ingest path (next.config.ts).
 * Cookieless: PostHog sets no cookie and stores nothing in the browser, and counts visitors with a daily hash it makes
 * on its servers (the project's cookieless setting must be on, or PostHog drops these events). No clicks, recordings,
 * surveys or flags, and no scripts loaded from PostHog. Off without a key (previews and local runs).
 */
export function SiteAnalytics({ apiKey }: { apiKey?: string }) {
  useEffect(() => {
    if (!apiKey) return;
    let cancelled = false;
    void import("posthog-js").then(({ default: posthog }) => {
      if (cancelled || posthog.__loaded) return;
      posthog.init(apiKey, {
        api_host: "/ingest",
        cookieless_mode: "always",
        person_profiles: "never",
        capture_pageview: "history_change",
        capture_pageleave: true,
        autocapture: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
        capture_heatmaps: false,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        disable_web_experiments: true,
        disable_external_dependency_loading: true,
        advanced_disable_flags: true,
        mask_personal_data_properties: true,
        before_send: pageOnly,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [apiKey]);
  return null;
}
