import "server-only";
import type { IconifyJSON } from "@iconify/types";
import { ICONES_EMBUTIDOS } from "@/lib/icones-embutidos";
import { iconeServico } from "@/lib/dominio";
import { Icone } from "./icone";

/**
 * Logo de um serviço renderizado no servidor como SVG inline. Resolve o ícone
 * a partir do mesmo conjunto embutido do painel, mas sem mandar a coleção
 * (~370 KB) para o navegador: só o <svg> do ícone usado sai no HTML.
 */

const COLECOES = new Map<string, IconifyJSON>(ICONES_EMBUTIDOS.map((c) => [c.prefix, c]));

function resolver(nome: string) {
  const [prefixo, icone] = nome.split(":");
  const colecao = prefixo && icone ? COLECOES.get(prefixo) : undefined;
  if (!colecao) return null;

  let atual = icone;
  for (let i = 0; i < 5; i++) {
    const dados = colecao.icons[atual];
    if (dados) {
      return {
        body: dados.body,
        largura: dados.width ?? colecao.width ?? 16,
        altura: dados.height ?? colecao.height ?? 16,
        left: dados.left ?? 0,
        top: dados.top ?? 0,
      };
    }
    const alias = colecao.aliases?.[atual];
    if (!alias) return null;
    atual = alias.parent;
  }
  return null;
}

export function LogoServico({ produto, className }: { produto: string; className?: string }) {
  const dados = resolver(iconeServico(produto));
  if (!dados) return <Icone nome="message-square-dot" className={className} />;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${dados.left} ${dados.top} ${dados.largura} ${dados.altura}`}
      width="1em"
      height="1em"
      className={className}
      aria-hidden
      focusable="false"
      dangerouslySetInnerHTML={{ __html: dados.body }}
    />
  );
}
