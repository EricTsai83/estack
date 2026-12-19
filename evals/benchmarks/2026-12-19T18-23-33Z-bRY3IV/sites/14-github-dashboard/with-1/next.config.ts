import type { NextConfig } from "next";
// Allow local development on volumes without native file notifications.
if (process.env.NODE_ENV === "development")
  process.env.WATCHPACK_POLLING ??= "1000";
const config: NextConfig = {
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
};
export default config;
