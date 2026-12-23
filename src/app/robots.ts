import type { MetadataRoute } from "next";
import { urlAbsoluta } from "@/components/marketing/site";

// Lido a cada requisição: o domínio vem de APP_URL em runtime, não do build.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/docs", "/numero-virtual", "/entrar", "/cadastrar", "/termos", "/privacidade", "/reembolso", "/llms.txt"],
        disallow: [
          // "/app$" + "/app/" em vez de "/app" para não bloquear /apple-icon.
          "/app$",
          "/app/",
          "/admin",
          "/api/",
          // Rotas com token na URL (links de e-mail) e fluxos sem valor de busca.
          "/redefinir-senha",
          "/verificar-email",
          "/esqueci-senha",
        ],
      },
    ],
    sitemap: urlAbsoluta("/sitemap.xml"),
  };
}
