import type { NextConfig } from "next";

// Static export: `npm run build` writes plain HTML/CSS/JS to `out/`, which Amplify
// (or any static host / S3 + CloudFront) serves. All data is fetched in the browser
// from the Go API, so there is no Next.js server at runtime.
const nextConfig: NextConfig = {
  output: "export",
  // /cake/ -> out/cake/index.html, so every static host resolves the page without rewrites.
  trailingSlash: true,
  // next/image optimisation needs a server; we use plain <img> with an SVG fallback instead.
  images: { unoptimized: true },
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
