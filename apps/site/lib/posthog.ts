import { analyticsFromEnv, noAnalytics, type Analytics, type AnalyticsEvent } from "@rendr/core/analytics";

/*
 * Product analytics from the website's server side (sign-ups, plans, top-ups, agents connected), sent to PostHog with
 * the account's id. Nothing runs in the browser and no cookie is set. Off unless POSTHOG_API_KEY is set.
 */

let shared: Analytics | undefined;

export function siteAnalytics(): Analytics {
  if (!shared) {
    try {
      shared = analyticsFromEnv(process.env);
    } catch (error) {
      // A bad POSTHOG_HOST turns analytics off, never the site.
      console.error("rendr: analytics is off", error);
      shared = noAnalytics;
    }
  }
  return shared;
}

/** Sends one event and waits for it (a serverless function may stop once it answers); never throws. */
export function track(event: AnalyticsEvent): Promise<void> {
  return siteAnalytics().capture(event);
}
