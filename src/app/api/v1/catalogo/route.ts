import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import { ErroApi } from "@/lib/erros-api";
import { LIMITES_API, MOEDA, comApiPublica, lerQuery, respostaOk, validar } from "@/lib/api-publica";
import { listarServicos, type Servico } from "@/lib/meusms";
import { cotarNumero, mensagemPublica } from "@/lib/pedidos";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "@/lib/precos";
import {
  ACRESCIMO_DDD,
  INFO_SERVIDOR,
  PAISES,
  aceitaOperadora,
  nomeServico,
  ordemDestaque,
  type Servidor,
} from "@/lib/dominio";

const CODIGOS_PAIS = new Set(PAISES.map((p) => p.codigo));

const esquema = z
  .object({
    servidor: z
      .enum(["1", "2", "3"], { error: "servidor deve ser 1, 2 ou 3." })
      .default("1")
      .transform((v) => Number(v) as Servidor),
    pais: z
      .string()
      .trim()
      .toLowerCase()
      .refine((p) => CODIGOS_PAIS.has(p), {
        error: "País inválido. Use um código da lista de países da documentação (ex.: brazil, usa).",
      })
      .optional(),
    produto: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "produto não pode ser vazio.")
      .max(64, "produto muito longo.")
      .optional(),
  })
  .strict();

async function servicosDoServidor(servidor: Servidor, requestId: string): Promise<Servico[]> {
  try {
    return await listarServicos(servidor);
  } catch (erro) {
    log.warn("api.catalogo.fornecedor_falhou", { request_id: requestId, servidor, erro });
    throw new ErroApi("indisponivel_temporariamente");
  }
}

/**
 * GET /api/v1/catalogo?servidor=1[&produto=whatsapp][&pais=usa]
 *
 * Serviços à venda no servidor, com preço e estoque. Sem `pais`, o preço é o
 * do Brasil. Preço em outro país exige `produto` (é uma cotação individual).
 */
export async function GET(req: Request) {
  return comApiPublica(req, LIMITES_API.catalogo, async ({ requestId }) => {
    const { servidor, pais, produto } = validar(esquema, lerQuery(req));
    const info = INFO_SERVIDOR[servidor];

    if (pais && pais !== "brazil" && !produto) {
      throw new ErroApi(
        "parametro_invalido",
        "Para consultar preço em outro país, informe também o produto.",
        { campo: "produto" },
      );
    }

    const opcoes = {
      operadoras: info.operadoras,
      aceita_ddd: info.permiteDdd,
      acrescimo_ddd_pct: info.permiteDdd ? Math.round(ACRESCIMO_DDD * 100) : null,
    };

    const servicos = await servicosDoServidor(servidor, requestId);

    // Cotação individual: mesmo cálculo usado na compra.
    if (produto) {
      const servico = servicos.find((s) => s.product === produto);
      let cotacao: Awaited<ReturnType<typeof cotarNumero>> = null;
      if (servico) {
        try {
          cotacao = await cotarNumero(produto, servidor, pais);
        } catch (erro) {
          log.warn("api.catalogo.cotacao_falhou", { request_id: requestId, produto, servidor, erro });
          throw new ErroApi("indisponivel_temporariamente", mensagemPublica(erro) || undefined);
        }
      }
      const itens =
        servico && cotacao
          ? [
              {
                produto,
                nome: nomeServico(produto),
                preco_centavos: cotacao.vendaCentavos,
                moeda: MOEDA,
                estoque: cotacao.estoque,
                aceita_operadora: aceitaOperadora(servidor, produto),
                paises: servico.countries ?? [],
              },
            ]
          : [];
      return respostaOk({ servidor, servidor_nome: info.rotulo, pais: pais ?? "brazil", moeda: MOEDA, opcoes, itens });
    }

    const [regras, markupPadraoPct] = await Promise.all([
      prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
      lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
    ]);

    const itens = servicos
      .flatMap((servico) => {
        const preco = calcularPreco(
          servico.price,
          escolherRegra(regras, servico.product, servidor),
          markupPadraoPct,
        );
        if (!preco) return [];
        return [
          {
            produto: servico.product,
            nome: nomeServico(servico.product),
            preco_centavos: preco.vendaCentavos,
            moeda: MOEDA,
            estoque: servico.count,
            aceita_operadora: aceitaOperadora(servidor, servico.product),
            paises: servico.countries ?? [],
          },
        ];
      })
      .sort(
        (a, b) => ordemDestaque(a.produto) - ordemDestaque(b.produto) || a.nome.localeCompare(b.nome, "pt-BR"),
      );

    return respostaOk({ servidor, servidor_nome: info.rotulo, pais: "brazil", moeda: MOEDA, opcoes, itens });
  });
}
