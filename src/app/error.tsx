"use client";

import { useEffect } from "react";
import NextLink from "next/link";
import { Button } from "@heroui/react";
import { PaginaEstado } from "@/components/pagina-estado";

export default function ErroGeral({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";

  return (
    <PaginaEstado
      telaCheia
      icone="lucide:circle-alert"
      titulo="Algo deu errado por aqui"
      texto={
        <>
          <p>Tivemos um problema ao carregar esta página. Tente de novo em instantes.</p>
          {digest && <p className="mono text-xs mt-2 opacity-70">Código: {digest}</p>}
        </>
      }
      acoes={
        <>
          <Button variant="primary" onPress={() => retry()}>
            Tentar de novo
          </Button>
          <NextLink href="/" className="button button--secondary">
            Ir para o início
          </NextLink>
        </>
      }
    />
  );
}
