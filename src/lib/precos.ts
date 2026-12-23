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
} as const;

const PADROES: Record<string, string> = {
  [CHAVES_CONFIG.markupPadraoPct]: "60",
  [CHAVES_CONFIG.recargaMinimaCentavos]: "1000",
  [CHAVES_CONFIG.recargaMaximaCentavos]: "500000",
  [CHAVES_CONFIG.nomeLoja]: "Hydra",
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

/** Catálogo de venda: o que o cliente pode comprar num servidor. */
export async function tabelaDePrecos(servidor: number) {
  const [regras, markupPadraoPct] = await Promise.all([
    prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
    lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
  ]);

  return { regras, markupPadraoPct, servidor };
}

export function formatarCentavos(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Centavos a partir de um texto digitado ("12,50", "12.50", "R$ 12,50"). */
export function paraCentavos(texto: string): number | null {
  const limpo = texto
    .replace(/[^\d,.-]/g, "")
    .replace(/\.(?=\d{3}\b)/g, "")
    .replace(",", ".");
  const numero = Number(limpo);
  if (!Number.isFinite(numero)) return null;
  return Math.round(numero * 100);
}
