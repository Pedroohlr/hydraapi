import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev abre em 127.0.0.1 (pra não disputar porta com outro processo em
  // "localhost"), e o HMR bloqueia cross-origin por padrão sem isso.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    // Sem isso o Turbopack sobe até C:\Users\Pedro procurando lockfile.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
