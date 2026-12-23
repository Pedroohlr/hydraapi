"use client";

import "./globals.css";
import { useEffect } from "react";

/**
 * Substitui o layout raiz quando ele próprio falha: precisa do próprio
 * <html>/<body> e não pode depender de nada além do CSS global.
 */
export default function ErroGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="pt-BR" className="dark h-full antialiased" data-theme="dark">
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <title>Instabilidade momentânea — Hydra</title>
        <main className="flex min-h-dvh flex-1 items-center justify-center px-4 py-16">
          <div className="mx-auto flex max-w-md flex-col items-center gap-5 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- svg estático */}
            <img src="/logo-icone.svg" alt="Hydra" className="size-12 rounded-xl" />
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">Estamos com uma instabilidade</h1>
              <p className="text-sm text-muted">
                O site não carregou como deveria. Seu saldo e seus pedidos estão seguros — tente
                de novo em instantes.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="button button--primary" onClick={() => retry()}>
                Tentar de novo
              </button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- recarga completa de propósito */}
              <a href="/" className="button button--secondary">
                Ir para o início
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
