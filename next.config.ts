import type { NextConfig } from "next";
import { existsSync } from "node:fs";
const config: NextConfig = {
  env: {
    ENTRANCE_ASSET: ["mp4", "webp"].every((ext) =>
      existsSync(`public/entrance-film.${ext}`),
    ) ? "/entrance-film" : "/hall-walk",
  },
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID,
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
          { key: "Permissions-Policy", value: "microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: { root: process.cwd() },
};
export default config;
