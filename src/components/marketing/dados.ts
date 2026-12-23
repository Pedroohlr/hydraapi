import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { listarServicos } from "@/lib/meusms";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "@/lib/precos";
import { SERVIDORES, ehDestaque, ordemDestaque } from "@/lib/dominio";
import { log } from "@/lib/log";

export { MARCA, urlBase, urlAbsoluta, contatoEmail } from "./site";

export type ItemVitrine = { produto: string; vendaCentavos: number };

/**
 * Menor preço de venda de cada serviço entre as rotas, com estoque > 0.
 * Mesma regra do painel: `PrecoServico` decide o que está à venda e
 * `calcularPreco` aplica o markup. Cache de 5 min compartilhado pela landing
 * e pelas páginas de serviço; se nenhuma rota responder, LANÇA — erro não é
 * cacheado, então a próxima visita tenta de novo.
 */
const vitrineCacheada = unstable_cache(
  async (): Promise<ItemVitrine[]> => {
    const [regras, markupPadraoPct] = await Promise.all([
      prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
      lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
    ]);

    const melhores = new Map<string, number>();
    let rotasOk = 0;

    await Promise.all(
      SERVIDORES.map(async (servidor) => {
        try {
          const servicos = await listarServicos(servidor);
          rotasOk++;
          for (const servico of servicos) {
            if (!servico.count) continue;
            const regra = escolherRegra(regras, servico.product, servidor);
            const preco = calcularPreco(servico.price, regra, markupPadraoPct);
            if (!preco) continue;
            const atual = melhores.get(servico.product);
            if (atual === undefined || preco.vendaCentavos < atual) {
              melhores.set(servico.product, preco.vendaCentavos);
            }
          }
        } catch {
          // Uma rota fora do ar não derruba a vitrine.
        }
      }),
    );

    if (rotasOk === 0) throw new Error("vitrine: nenhuma rota respondeu");

    return [...melhores.entries()]
      .map(([produto, vendaCentavos]) => ({ produto, vendaCentavos }))
      .sort((a, b) => {
        const da = ehDestaque(a.produto);
        const db = ehDestaque(b.produto);
        if (da !== db) return da ? -1 : 1;
        if (da && db) return ordemDestaque(a.produto) - ordemDestaque(b.produto);
        return a.vendaCentavos - b.vendaCentavos;
      });
  },
  ["marketing-vitrine-v1"],
  { revalidate: 300, tags: ["vitrine"] },
);

/** Vitrine completa, ou `null` se o catálogo estiver indisponível agora. */
export async function obterVitrine(): Promise<ItemVitrine[] | null> {
  try {
    return await vitrineCacheada();
  } catch (erro) {
    // Em `next build` sem banco/chave isso é esperado: a página sai com o
    // aviso e o ISR refaz em até 5 min já em produção.
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      log.warn("marketing.vitrine_indisponivel", { erro });
    }
    return null;
  }
}

/** "A partir de" de um serviço; `null` = sem preço público agora. */
export async function precoAPartirDe(produto: string): Promise<number | null> {
  const vitrine = await obterVitrine();
  return vitrine?.find((i) => i.produto === produto)?.vendaCentavos ?? null;
}
