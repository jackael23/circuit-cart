import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents is off: every page reads the login cookie (dynamic), and Jarvis's routes use
  // route segment config (runtime/dynamic), which cacheComponents does not allow.
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
