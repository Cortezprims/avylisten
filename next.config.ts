import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "standalone" est compatible Vercel (ignoré) ; utile pour le Docker local.
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
