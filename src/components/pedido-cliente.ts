import type { Pedido } from "@prisma/client";

/**
 * Forma serializável do pedido de número que as telas do cliente usam. Pura
 * e sem dependência de servidor: o Server Component converte com
 * `serializarPedido`, e o polling normaliza a resposta da rota com
 * `normalizarPedido` (aceita `{ pedido: {...} }` ou o objeto direto, com
 * `estornado` booleano ou `estornadoEm`).
 *
 * Nunca carrega custo, id do fornecedor nem detalhes internos.
 */

export type MensagemSms = {
  code: string | null;
  text: string | null;
  sender: string | null;
  received_at: string | null;
};

export type PedidoCliente = {
  id: string;
  produto: string;
  servidor: number | null;
  pais: string;
  operadora: string | null;
  telefone: string | null;
  vendaCentavos: number;
  status: string;
  mensagens: MensagemSms[];
  recebeuSms: boolean;
  estornado: boolean;
  estornadoEm: string | null;
  motivoEstorno: string | null;
  expiraEm: string | null;
  /** Cancelamento automático agendado (preferência da conta), se houver. */
  cancelarAutoEm: string | null;
  criadoEm: string;
};

function iso(valor: Date | string | null | undefined): string | null {
  if (!valor) return null;
  return valor instanceof Date ? valor.toISOString() : String(valor);
}

function mensagens(bruto: unknown): MensagemSms[] {
  if (!Array.isArray(bruto)) return [];
  return bruto
    .filter((m): m is Record<string, unknown> => typeof m === "object" && m !== null)
    .map((m) => ({
      code: typeof m.code === "string" && m.code ? m.code : null,
      text: typeof m.text === "string" && m.text ? m.text : null,
      sender: typeof m.sender === "string" && m.sender ? m.sender : null,
      received_at: typeof m.received_at === "string" ? m.received_at : null,
    }));
}

export function serializarPedido(p: Pedido): PedidoCliente {
  return {
    id: p.id,
    produto: p.produto,
    servidor: p.servidor,
    pais: p.pais,
    operadora: p.operadora,
    telefone: p.telefone,
    vendaCentavos: p.vendaCentavos,
    status: p.status,
    mensagens: mensagens(p.mensagens),
    recebeuSms: p.recebeuSms,
    estornado: p.estornadoEm !== null,
    estornadoEm: iso(p.estornadoEm),
    motivoEstorno: p.motivoEstorno,
    expiraEm: iso(p.expiraEm),
    cancelarAutoEm: iso(p.cancelarAutoEm),
    criadoEm: p.criadoEm.toISOString(),
  };
}

/** Converte a resposta JSON do polling. Campos ausentes mantêm o valor anterior. */
export function normalizarPedido(json: unknown, anterior: PedidoCliente): PedidoCliente {
  const raiz = (json ?? {}) as Record<string, unknown>;
  const d = (
    raiz.pedido && typeof raiz.pedido === "object" ? raiz.pedido : raiz
  ) as Record<string, unknown>;

  const texto = (v: unknown, padrao: string | null) =>
    typeof v === "string" ? v : v === null ? null : padrao;

  const estornadoEm =
    "estornadoEm" in d ? iso(d.estornadoEm as string | null) : anterior.estornadoEm;
  const estornado =
    typeof d.estornado === "boolean" ? d.estornado : estornadoEm !== null || anterior.estornado;

  return {
    id: typeof d.id === "string" ? d.id : anterior.id,
    produto: typeof d.produto === "string" ? d.produto : anterior.produto,
    servidor: typeof d.servidor === "number" ? d.servidor : anterior.servidor,
    pais: typeof d.pais === "string" ? d.pais : anterior.pais,
    operadora: texto(d.operadora, anterior.operadora),
    telefone: texto(d.telefone, anterior.telefone),
    vendaCentavos: typeof d.vendaCentavos === "number" ? d.vendaCentavos : anterior.vendaCentavos,
    status: typeof d.status === "string" ? d.status : anterior.status,
    mensagens: "mensagens" in d ? mensagens(d.mensagens) : anterior.mensagens,
    recebeuSms: typeof d.recebeuSms === "boolean" ? d.recebeuSms : anterior.recebeuSms,
    estornado,
    estornadoEm,
    motivoEstorno: texto(d.motivoEstorno, anterior.motivoEstorno),
    expiraEm: "expiraEm" in d ? iso(d.expiraEm as string | null) : anterior.expiraEm,
    cancelarAutoEm: "cancelarAutoEm" in d ? iso(d.cancelarAutoEm as string | null) : anterior.cancelarAutoEm,
    criadoEm: typeof d.criadoEm === "string" ? d.criadoEm : anterior.criadoEm,
  };
}
