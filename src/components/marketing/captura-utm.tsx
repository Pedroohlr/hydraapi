"use client";

import { useEffect } from "react";

/**
 * Atribuição first-touch: na primeira visita grava `hydra_utm` (JSON com
 * utm_source/utm_medium/utm_campaign/referrer, 30 dias). Visitas seguintes não
 * sobrescrevem. O cadastro lê esse cookie e grava no Usuario.
 */
const NOME = "hydra_utm";
const MAX_IDADE_S = 30 * 24 * 60 * 60;
const MAX_CAMPO = 200;

function limpar(valor: string | null): string | null {
  const v = valor?.trim();
  return v ? v.slice(0, MAX_CAMPO) : null;
}

export function CapturaUtm() {
  useEffect(() => {
    try {
      if (document.cookie.split("; ").some((c) => c.startsWith(`${NOME}=`))) return;

      const params = new URLSearchParams(window.location.search);
      let referrer: string | null = null;
      if (document.referrer) {
        try {
          const ref = new URL(document.referrer);
          // Navegação interna não é origem de tráfego.
          if (ref.host !== window.location.host) referrer = limpar(ref.origin + ref.pathname);
        } catch {
          referrer = null;
        }
      }

      const dados = {
        utm_source: limpar(params.get("utm_source")),
        utm_medium: limpar(params.get("utm_medium")),
        utm_campaign: limpar(params.get("utm_campaign")),
        referrer,
      };

      const seguro = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie =
        `${NOME}=${encodeURIComponent(JSON.stringify(dados))}; Max-Age=${MAX_IDADE_S}; Path=/; SameSite=Lax${seguro}`;
    } catch {
      // Cookies bloqueados: atribuição é opcional.
    }
  }, []);

  return null;
}
