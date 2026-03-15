import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "sns-webpic-qc.xhscdn.com",
      },
    ],
  },
};

export default nextConfig;
