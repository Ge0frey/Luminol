import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Don't write an AGENTS.md into the repository during `next dev` or `next build`.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
