import type { CaptureResult, Properties } from "posthog-js";

/*
 * Website visits go to PostHog from the browser (components/site-analytics.tsx): page views only, cookieless. Sign-in
 * and checkout links carry private values in the query string (device codes, payment ids), so every address in an
 * event keeps only its origin and path. PostHog reads campaign tags (utm_*) from the address before this runs, so
 * those still arrive as their own properties.
 */

function pageOnlyValue(value: unknown): unknown {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return value;
  try {
    const { origin, pathname } = new URL(value);
    return origin + pathname;
  } catch {
    return value;
  }
}

function pageOnlyProperties(properties: Properties): Properties {
  return Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, pageOnlyValue(value)]));
}

export function pageOnly(event: CaptureResult | null): CaptureResult | null {
  if (!event) return event;
  return {
    ...event,
    properties: pageOnlyProperties(event.properties),
    ...(event.$set ? { $set: pageOnlyProperties(event.$set) } : {}),
    ...(event.$set_once ? { $set_once: pageOnlyProperties(event.$set_once) } : {}),
  };
}

/**
 * Where the site's /ingest path forwards PostHog's requests, so ad blockers that drop posthog.com don't drop visits.
 * POSTHOG_HOST is read as the server's analytics reads it (trimmed, https only); a bad one gives undefined, and the
 * site then builds without the forwarding rather than not at all.
 */
export function postHogUpstream(host?: string): { ingest: string; assets: string } | undefined {
  const ingest = (host?.trim() || "https://us.i.posthog.com").replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(ingest)) return undefined;
  return { ingest, assets: ingest.replace(/^https:\/\/(us|eu)\.i\./i, "https://$1-assets.i.") };
}
