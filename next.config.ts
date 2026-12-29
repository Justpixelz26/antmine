import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false, reactStrictMode: false, poweredByHeader: false, turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      { source: "/world/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};
export default config;
