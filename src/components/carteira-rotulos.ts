import type { TipoLancamento } from "@prisma/client";

/** Rótulos do extrato e das recargas, compartilhados pela carteira, CSV e recibo. */
export const ROTULO_LANCAMENTO: Record<
  TipoLancamento,
  { texto: string; cor: "success" | "danger" | "default" | "accent"; icone: string }
> = {
  RECARGA: { texto: "Recarga", cor: "success", icone: "lucide:arrow-down-to-line" },
  COMPRA: { texto: "Compra", cor: "default", icone: "lucide:shopping-cart" },
  ESTORNO: { texto: "Devolução", cor: "success", icone: "lucide:undo-2" },
  AJUSTE: { texto: "Ajuste", cor: "accent", icone: "lucide:pencil" },
  BONUS: { texto: "Bônus", cor: "success", icone: "lucide:sparkles" },
};

export const FILTROS_EXTRATO = {
  todos: { rotulo: "Tudo", tipos: null },
  recargas: { rotulo: "Recargas", tipos: ["RECARGA"] },
  compras: { rotulo: "Compras", tipos: ["COMPRA"] },
  devolucoes: { rotulo: "Devoluções", tipos: ["ESTORNO"] },
  ajustes: { rotulo: "Ajustes e bônus", tipos: ["AJUSTE", "BONUS"] },
} satisfies Record<string, { rotulo: string; tipos: TipoLancamento[] | null }>;
export type FiltroExtrato = keyof typeof FILTROS_EXTRATO;

export function filtroExtrato(valor: unknown): FiltroExtrato {
  return typeof valor === "string" && valor in FILTROS_EXTRATO ? (valor as FiltroExtrato) : "todos";
}

export const STATUS_PAGAMENTO: Record<
  string,
  { texto: string; cor: "success" | "warning" | "default" | "danger" }
> = {
  PENDENTE: { texto: "Aguardando pagamento", cor: "warning" },
  PAGO: { texto: "Pago", cor: "success" },
  EXPIRADO: { texto: "Não concluído", cor: "default" },
  FALHOU: { texto: "Recusado", cor: "danger" },
  REEMBOLSADO: { texto: "Reembolsado", cor: "default" },
};

const METODO: Record<string, string> = { card: "Cartão", pix: "Pix", boleto: "Boleto", link: "Link" };

export function rotuloMetodo(metodo: string | null | undefined): string | null {
  if (!metodo) return null;
  return METODO[metodo] ?? metodo;
}
