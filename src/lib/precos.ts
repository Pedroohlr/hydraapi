import "server-only";
import { prisma } from "./prisma";
import type { PrecoServico } from "@prisma/client";

/**
 * Converte o custo do meusms no preço de venda ao cliente.
 *
 * A regra é: markup percentual global, que cada serviço pode sobrescrever —
 * por markup próprio, por preço fixo ou por piso. Markup percentual é o
 * padrão porque o custo no meusms muda ao longo do dia; tabela fixa só
 * protege a margem se alguém revisar os números, e ninguém revisa.
 */

export const CHAVES_CONFIG = {
  markupPadraoPct: "markup_padrao_pct",
  recargaMinimaCentavos: "recarga_minima_centavos",
  recargaMaximaCentavos: "recarga_maxima_centavos",
  nomeLoja: "nome_loja",
  // Antifraude (lidos por pedidos.ts e stripe.ts; editáveis em /admin/config).
  limiteNumerosAtivos: "limite_numeros_ativos",
  limiteComprasDia: "limite_compras_dia",
  limiteRecargaDiaCentavos: "limite_recarga_dia_centavos",
  limiteRecargaDiaContaNovaCentavos: "limite_recarga_dia_conta_nova_centavos",
  diasContaNova: "dias_conta_nova",
} as const;

const PADROES: Record<string, string> = {
  [CHAVES_CONFIG.markupPadraoPct]: "60",
  [CHAVES_CONFIG.recargaMinimaCentavos]: "1000",
  [CHAVES_CONFIG.recargaMaximaCentavos]: "500000",
  [CHAVES_CONFIG.nomeLoja]: "Hydra",
  [CHAVES_CONFIG.limiteNumerosAtivos]: "5",
  [CHAVES_CONFIG.limiteComprasDia]: "50",
  [CHAVES_CONFIG.limiteRecargaDiaCentavos]: "200000",
  [CHAVES_CONFIG.limiteRecargaDiaContaNovaCentavos]: "30000",
  [CHAVES_CONFIG.diasContaNova]: "7",
};

export async function lerConfig(chave: string): Promise<string> {
  const registro = await prisma.config.findUnique({ where: { chave } });
  return registro?.valor ?? PADROES[chave] ?? "";
}

export async function lerConfigNumero(chave: string): Promise<number> {
  const bruto = await lerConfig(chave);
  const numero = Number(bruto);
  if (Number.isFinite(numero)) return numero;
  return Number(PADROES[chave] ?? 0);
}

export async function gravarConfig(chave: string, valor: string) {
  await prisma.config.upsert({
    where: { chave },
    create: { chave, valor },
    update: { valor },
  });
}

/** Toda a config de uma vez, com os padrões preenchidos. */
export async function lerTodaConfig(): Promise<Record<string, string>> {
  const registros = await prisma.config.findMany();
  const mapa: Record<string, string> = { ...PADROES };
  for (const r of registros) mapa[r.chave] = r.valor;
  return mapa;
}

/**
 * Regra aplicável a um produto num servidor. A mais específica ganha: regra
 * com servidor definido tem prioridade sobre a regra geral do produto.
 */
export function escolherRegra(
  regras: PrecoServico[],
  produto: string,
  servidor: number,
): PrecoServico | null {
  const doProduto = regras.filter((r) => r.produto === produto);
  return (
    doProduto.find((r) => r.servidor === servidor) ??
    doProduto.find((r) => r.servidor === null) ??
    null
  );
}

export type Precificacao = {
  vendaCentavos: number;
  custoCentavos: number;
  margemCentavos: number;
  /** Como o preço saiu: útil pro admin entender a tabela. */
  origem: "preco_fixo" | "markup_proprio" | "markup_padrao";
  markupAplicadoPct: number | null;
};

/**
 * Preço de venda a partir do custo. Sempre arredonda o centavo para cima:
 * truncar favoreceria o cliente em toda venda e, com ticket de centavos, isso
 * come a margem.
 */
export function calcularPreco(
  custoReais: string | number,
  regra: PrecoServico | null,
  markupPadraoPct: number,
): Precificacao | null {
  if (!regra || !regra.ativo) return null;

  const custoCentavos = Math.round(Number(custoReais) * 100);
  if (!Number.isFinite(custoCentavos) || custoCentavos < 0) return null;

  let vendaCentavos: number;
  let origem: Precificacao["origem"];
  let markupAplicadoPct: number | null = null;

  if (regra.precoFixoCentavos !== null) {
    vendaCentavos = regra.precoFixoCentavos;
    origem = "preco_fixo";
  } else {
    const pct = regra.markupPct !== null ? Number(regra.markupPct) : markupPadraoPct;
    markupAplicadoPct = pct;
    origem = regra.markupPct !== null ? "markup_proprio" : "markup_padrao";
    vendaCentavos = Math.ceil(custoCentavos * (1 + pct / 100));
  }

  if (regra.minimoCentavos !== null) {
    vendaCentavos = Math.max(vendaCentavos, regra.minimoCentavos);
  }

  // Vender abaixo do custo só por configuração errada — o admin vê o aviso,
  // mas não deixamos passar silenciosamente.
  vendaCentavos = Math.max(vendaCentavos, 1);

  return {
    vendaCentavos,
    custoCentavos,
    margemCentavos: vendaCentavos - custoCentavos,
    origem,
    markupAplicadoPct,
  };
}

// Formatação mora em `formato.ts` (segura para client); reexportada aqui
// para não quebrar imports antigos do lado do servidor.
export { formatarCentavos, paraCentavos } from "./formato";
