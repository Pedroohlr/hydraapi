import "server-only";
import { emailContato } from "@/lib/empresa";

/** Nome público da marca nas páginas de marketing. */
export const MARCA = "Hydra";

/**
 * URL pública do site (canonical, sitemap, OG). Vem de APP_URL; sem ela (dev,
 * build sem a variável) cai em localhost — nunca num domínio inventado.
 */
export function urlBase(): URL {
  const bruto = process.env.APP_URL?.trim();
  if (bruto) {
    try {
      const url = new URL(bruto);
      if (url.protocol === "http:" || url.protocol === "https:") return new URL(url.origin);
    } catch {
      // APP_URL malformada: o boot (env.ts) já acusa; aqui só não quebra a página.
    }
  }
  return new URL(`http://localhost:${process.env.PORT || 3000}`);
}

export function urlAbsoluta(caminho: string): string {
  return new URL(caminho, urlBase()).toString();
}

/**
 * Base pública da API REST, sem barra no fim. Com API_URL (ex.:
 * https://api.hydrapi.store/v1) usa o subdomínio dedicado — o next.config
 * reescreve `api.<domínio>/v1/...` para `/api/v1/...`. Sem ela, cai no próprio site.
 */
export function urlApi(): string {
  const bruto = process.env.API_URL?.trim();
  if (bruto) {
    try {
      const url = new URL(bruto);
      if (url.protocol === "http:" || url.protocol === "https:") return url.toString().replace(/\/+$/, "");
    } catch {
      // API_URL malformada: usa o fallback.
    }
  }
  return `${urlBase().origin}/api/v1`;
}

/** E-mail de contato público (CONTATO_EMAIL, com fallback no de suporte). */
export function contatoEmail(): string {
  return emailContato();
}
