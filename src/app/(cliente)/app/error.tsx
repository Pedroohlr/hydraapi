"use client";

import { useEffect } from "react";
import NextLink from "next/link";
import { Button } from "@heroui/react";
import { PaginaEstado } from "@/components/pagina-estado";

/**
 * Erro dentro do painel (o menu continua visível). O caso típico é
 * instabilidade de um serviço externo — nada se perde, é só tentar de novo.
 */
export default function ErroPainel({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";

  return (
    <PaginaEstado
      icone="lucide:wifi-off"
      titulo="Não conseguimos carregar esta parte agora"
      texto={
        <>
          <p>
            Pode ser uma instabilidade momentânea. Seu saldo e seus pedidos estão seguros, e
            números em andamento continuam valendo.
          </p>
          {digest && <p className="mono text-xs mt-2 opacity-70">Código: {digest}</p>}
        </>
      }
      acoes={
        <>
          <Button variant="primary" onPress={() => retry()}>
            Tentar de novo
          </Button>
          <NextLink href="/app/suporte/novo" className="button button--secondary">
            Falar com o suporte
          </NextLink>
        </>
      }
    />
  );
}
