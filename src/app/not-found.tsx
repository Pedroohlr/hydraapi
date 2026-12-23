import NextLink from "next/link";
import type { Metadata } from "next";
import { PaginaEstado } from "@/components/pagina-estado";

export const metadata: Metadata = { title: "Página não encontrada", robots: { index: false } };

export default function NaoEncontrada() {
  return (
    <PaginaEstado
      telaCheia
      icone="lucide:search-x"
      codigo="ERRO 404"
      titulo="Página não encontrada"
      texto="O endereço pode ter mudado ou o link está incompleto."
      acoes={
        <>
          <NextLink href="/" className="button button--primary">
            Ir para o início
          </NextLink>
          <NextLink href="/app" className="button button--secondary">
            Abrir meu painel
          </NextLink>
        </>
      }
    />
  );
}
