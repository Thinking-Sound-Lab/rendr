/** Product analytics (`@rendr/core/analytics`): light enough for the website, which imports it on its own. */
export {
  analyticsFromEnv,
  DEFAULT_POSTHOG_HOST,
  EVENTS,
  eventId,
  noAnalytics,
  PostHogAnalytics,
  type Analytics,
  type AnalyticsEvent,
  type PostHogOptions,
} from "./analytics.ts";
export { CLIENT_HEADER, cleanName, clientHeader, detectAgent, parseClient, type ClientInfo, type Surface } from "./agent.ts";
