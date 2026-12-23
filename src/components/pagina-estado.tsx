"use client";

import NextLink from "next/link";
import { Icon } from "@iconify/react";
import "@/components/icones-extras";

/**
 * Tela de estado com a marca (404, erro, fora do ar). `telaCheia` centraliza
 * na viewport — para páginas fora do painel; dentro do painel ocupa só o
 * conteúdo.
 */
export function PaginaEstado({
  icone,
  codigo,
  titulo,
  texto,
  acoes,
  telaCheia = false,
}: {
  icone: string;
  codigo?: string;
  titulo: string;
  texto: React.ReactNode;
  acoes?: React.ReactNode;
  telaCheia?: boolean;
}) {
  const conteudo = (
    <div className="mx-auto flex max-w-md flex-col items-center text-center gap-5">
      {telaCheia && (
        <NextLink href="/" className="flex items-center gap-2 mb-4" aria-label="Página inicial">
          {/* eslint-disable-next-line @next/next/no-img-element -- svg estático */}
          <img src="/logo-icone.svg" alt="" className="size-9 rounded-lg" />
          <span className="font-semibold">Hydra</span>
        </NextLink>
      )}
      <div className="relative">
        <div aria-hidden className="absolute inset-0 -m-6 rounded-full bg-accent/10 blur-2xl" />
        <div className="relative size-16 rounded-2xl bg-surface border border-border flex items-center justify-center">
          <Icon icon={icone} className="size-8 text-accent" aria-hidden />
        </div>
      </div>
      <div className="space-y-2">
        {codigo && <p className="mono text-xs font-semibold tracking-widest text-muted">{codigo}</p>}
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{titulo}</h1>
        <div className="text-muted text-sm">{texto}</div>
      </div>
      {acoes && <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">{acoes}</div>}
    </div>
  );

  if (!telaCheia) return <div className="py-12 sm:py-20">{conteudo}</div>;
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center px-4 py-16 bg-background text-foreground">
      {conteudo}
    </main>
  );
}
