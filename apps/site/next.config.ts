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
  // skipTrailingSlashRedirect (below) turns Next's own redirect off, so these pages say which of /blog and /blog/ is the
  // one to index. middleware.ts does it for /pricing/.
  async redirects() {
    return [
      // The games rendr had for a week in December 2026.
      { source: "/game/:path*", destination: "/", permanent: true },
      { source: "/:section(product|skills|blog|terms|privacy)/", destination: "/:section", permanent: true },
      { source: "/:section(product|blog)/:page/", destination: "/:section/:page", permanent: true },
    ];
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
