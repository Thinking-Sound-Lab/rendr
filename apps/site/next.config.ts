import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/oauth/authorize", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "private, no-store" },
    ] }];
  },
  reactStrictMode: true,
  // Prices come from @rendr/core's catalog, which is TypeScript.
  transpilePackages: ["@rendr/core"],
};

export default nextConfig;
