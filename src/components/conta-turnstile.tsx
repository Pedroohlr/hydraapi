"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";

type ApiTurnstile = {
  render: (el: HTMLElement, opcoes: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: ApiTurnstile;
  }
}

/**
 * Widget do Cloudflare Turnstile em modo explícito (o implícito não
 * re-renderiza em navegação client-side). Injeta o campo
 * `cf-turnstile-response` no <form> onde estiver. `reiniciar` muda a cada
 * tentativa: o token é de uso único, então recria após cada envio.
 */
export function Turnstile({ siteKey, reiniciar }: { siteKey: string; reiniciar?: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const idRef = useRef<string | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    const api = window.turnstile;
    if (!pronto || !ref.current || !api) return;
    idRef.current = api.render(ref.current, {
      sitekey: siteKey,
      language: "pt-br",
      theme: "dark",
      size: "flexible",
    });
    return () => {
      if (idRef.current) api.remove(idRef.current);
      idRef.current = null;
    };
  }, [pronto, siteKey]);

  useEffect(() => {
    if (reiniciar && idRef.current) window.turnstile?.reset(idRef.current);
  }, [reiniciar]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setPronto(true)}
      />
      <div ref={ref} className="min-h-[65px]" />
    </>
  );
}
