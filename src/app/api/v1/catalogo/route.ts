import { comApiPublica } from "@/lib/api-publica";
import { listarServicos } from "@/lib/meusms";
import { prisma } from "@/lib/prisma";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "@/lib/precos";
import { ehServidor, nomeServico, type Servidor } from "@/lib/dominio";

/** GET /api/v1/catalogo?servidor=1 — serviços à venda, com preço e estoque. */
export async function GET(req: Request) {
  return comApiPublica(req, { max: 60, janelaMs: 60_000 }, async () => {
    const url = new URL(req.url);
    const bruto = Number(url.searchParams.get("servidor"));
    const servidor: Servidor = ehServidor(bruto) ? bruto : 1;

    const [servicos, regras, markupPadraoPct] = await Promise.all([
      listarServicos(servidor),
      prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
      lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
    ]);

    const itens = servicos.flatMap((servico) => {
      const regra = escolherRegra(regras, servico.product, servidor);
      const preco = calcularPreco(servico.price, regra, markupPadraoPct);
      if (!preco) return [];
      return [
        {
          produto: servico.product,
          nome: nomeServico(servico.product),
          vendaCentavos: preco.vendaCentavos,
          estoque: servico.count,
        },
      ];
    });

    return Response.json({ ok: true, data: { servidor, itens } });
  });
}
