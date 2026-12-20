import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // A board is saved as its whole CRDT document, up to 4 MB of base64 (the database checks the same limit).
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};

export default config;
