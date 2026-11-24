import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Prices come from @rendr/core's catalog, which is TypeScript.
  transpilePackages: ["@rendr/core"],
};

export default nextConfig;
