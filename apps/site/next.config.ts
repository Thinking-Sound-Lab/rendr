import type { NextConfig } from "next";

import { postHogUpstream } from "./lib/analytics.ts";

const posthog = postHogUpstream(process.env.POSTHOG_HOST);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/oauth/authorize", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "private, no-store" },
    ] }];
  },
  // Website visits reach PostHog through the site's own address (components/site-analytics.tsx).
  async rewrites() {
    if (!posthog) return [];
    return [
      { source: "/ingest/static/:path*", destination: `${posthog.assets}/static/:path*` },
      { source: "/ingest/array/:path*", destination: `${posthog.assets}/array/:path*` },
      { source: "/ingest/:path*", destination: `${posthog.ingest}/:path*` },
    ];
  },
  // PostHog's addresses end in a slash (/e/); redirecting them would drop the request.
  skipTrailingSlashRedirect: true,
  reactStrictMode: true,
  // Prices come from @rendr/core's catalog, which is TypeScript.
  transpilePackages: ["@rendr/core"],
};

export default nextConfig;
