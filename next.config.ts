import path from "node:path";
import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

/**
 * CSP das páginas públicas (landing, docs, login…). Estas podem ser
 * estáticas/ISR, então não há nonce por requisição: o App Router injeta
 * scripts inline (payload do RSC), o que exige 'unsafe-inline' em script-src.
 * As áreas logadas (/app, /admin) são dinâmicas e recebem uma CSP mais
 * estrita, com nonce + 'strict-dynamic', montada em src/proxy.ts.
 *
 * - Stripe Checkout é redirect (sem iframe/script da Stripe); form-action
 *   inclui o checkout porque alguns navegadores aplicam form-action ao
 *   redirect que vem depois de um POST.
 * - Turnstile (opcional) precisa de script + iframe em challenges.cloudflare.com.
 * - Ícones Iconify vêm embutidos no bundle (sem fetch externo); next/font é
 *   servida do próprio domínio.
 */
const CF = "https://challenges.cloudflare.com";
const cspPublica = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${CF}${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${CF}${dev ? " ws: wss:" : ""}`,
  `frame-src ${CF}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com",
  "frame-ancestors 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const cabecalhosSeguranca = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // HSTS só em produção: em dev (http://127.0.0.1) o navegador guardaria a regra.
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Build autocontido em .next/standalone — usado pelo Dockerfile.
  output: "standalone",
  poweredByHeader: false,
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
  /**
   * Subdomínio da API (api.hydrapi.store): `/v1/...` vira `/api/v1/...`.
   * Qualquer outro caminho nesse host (exceto /api/*) cai no 404 em JSON da
   * API — o site não aparece duplicado no subdomínio. A raiz leva à documentação.
   */
  async rewrites() {
    const hostApi = [{ type: "host" as const, value: "api\\..+" }];
    return {
      beforeFiles: [
        { source: "/v1", has: hostApi, destination: "/api/v1/openapi.json" },
        { source: "/v1/:caminho*", has: hostApi, destination: "/api/v1/:caminho*" },
        { source: "/:caminho((?!api/|api$|v1/|v1$).+)", has: hostApi, destination: "/api/v1/:caminho" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    const site = (process.env.APP_URL || "").replace(/\/+$/, "");
    if (!site) return [];
    return [
      { source: "/", has: [{ type: "host", value: "api\\..+" }], destination: `${site}/docs`, permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: cabecalhosSeguranca },
      {
        // Tudo menos /app e /admin (lá a CSP com nonce vem do proxy.ts).
        source: "/((?!app/|app$|admin/|admin$).*)",
        headers: [{ key: "Content-Security-Policy", value: cspPublica }],
      },
    ];
  },
};

export default nextConfig;
