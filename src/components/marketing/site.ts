import "server-only";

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

/** E-mail de contato público (opcional). */
export function contatoEmail(): string | null {
  const email = process.env.CONTATO_EMAIL?.trim();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
