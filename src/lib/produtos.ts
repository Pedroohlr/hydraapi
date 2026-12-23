import "server-only";
import { prisma } from "./prisma";
import { PRODUTOS_LOJA, type ProdutoLoja } from "./dominio";

/**
 * Status de cada produto da loja. Fonte única de verdade: a UI lê daqui para
 * desenhar as abas e a página "em breve", e TODA action/rota de compra chama
 * `exigirProdutoAtivo` — esconder na tela não basta, server action é
 * alcançável por POST direto.
 *
 * O admin pode sobrescrever pelo Config (`produto_status_<id>`), mas só
 * produtos com backend pronto (`PRODUTOS_COM_BACKEND`) podem ficar ativos.
 */

export type IdProduto = "numeros" | "proxies" | "contas" | "email";
export type StatusProduto = "ativo" | "em_breve";

const PADRAO: Record<IdProduto, StatusProduto> = {
  numeros: "ativo",
  proxies: "em_breve",
  contas: "em_breve",
  email: "em_breve",
};

/** Produtos que têm compra implementada de ponta a ponta. */
export const PRODUTOS_COM_BACKEND: IdProduto[] = ["numeros", "proxies"];

export const chaveStatusProduto = (id: IdProduto) => `produto_status_${id}`;

export async function statusDosProdutos(): Promise<Record<IdProduto, StatusProduto>> {
  const registros = await prisma.config.findMany({
    where: { chave: { startsWith: "produto_status_" } },
  });
  const status = { ...PADRAO };
  for (const r of registros) {
    const id = r.chave.replace("produto_status_", "") as IdProduto;
    if (!(id in status)) continue;
    if (r.valor === "ativo" && PRODUTOS_COM_BACKEND.includes(id)) status[id] = "ativo";
    else if (r.valor === "em_breve") status[id] = "em_breve";
  }
  return status;
}

export async function produtoAtivo(id: IdProduto): Promise<boolean> {
  return (await statusDosProdutos())[id] === "ativo";
}

export class ProdutoIndisponivel extends Error {
  constructor(public produto: IdProduto) {
    super("Este produto ainda não está disponível.");
  }
}

/** Lança `ProdutoIndisponivel` quando o produto não está à venda. */
export async function exigirProdutoAtivo(id: IdProduto): Promise<void> {
  if (!(await produtoAtivo(id))) throw new ProdutoIndisponivel(id);
}

export type ProdutoComStatus = ProdutoLoja & { status: StatusProduto };

/** As abas da loja com o status já resolvido, para passar a componentes client. */
export async function produtosDaLoja(): Promise<ProdutoComStatus[]> {
  const status = await statusDosProdutos();
  return PRODUTOS_LOJA.map((p) => {
    const s = status[p.id as IdProduto] ?? "em_breve";
    return { ...p, status: s, disponivel: s === "ativo" };
  });
}
