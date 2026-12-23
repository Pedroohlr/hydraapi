import NextLink from "next/link";
import { PaginaEstado } from "@/components/pagina-estado";

export default function NaoEncontradaPainel() {
  return (
    <PaginaEstado
      icone="lucide:search-x"
      codigo="ERRO 404"
      titulo="Não encontramos isso"
      texto="O pedido ou a página que você procura não existe ou não pertence à sua conta."
      acoes={
        <>
          <NextLink href="/app" className="button button--primary">
            Voltar ao painel
          </NextLink>
          <NextLink href="/app/pedidos" className="button button--secondary">
            Meus pedidos
          </NextLink>
        </>
      }
    />
  );
}
