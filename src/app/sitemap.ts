import type { MetadataRoute } from "next";
import { urlAbsoluta } from "@/components/marketing/site";
import { PAGINAS_SERVICO } from "@/components/marketing/servicos";

// Domínio de APP_URL em runtime (o build pode não ter a variável).
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const agora = new Date();
  return [
    { url: urlAbsoluta("/"), lastModified: agora, changeFrequency: "daily", priority: 1 },
    { url: urlAbsoluta("/numero-virtual"), lastModified: agora, changeFrequency: "daily", priority: 0.8 },
    ...PAGINAS_SERVICO.map((p) => ({
      url: urlAbsoluta(`/numero-virtual/${p.slug}`),
      lastModified: agora,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    { url: urlAbsoluta("/docs"), lastModified: agora, changeFrequency: "weekly", priority: 0.6 },
    { url: urlAbsoluta("/cadastrar"), changeFrequency: "monthly", priority: 0.5 },
    { url: urlAbsoluta("/entrar"), changeFrequency: "monthly", priority: 0.3 },
  ];
}
