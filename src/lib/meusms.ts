import "server-only";
import { z } from "zod";
import { API_BASE, obterApiKey } from "./config";
import type { Servidor } from "./dominio";
import { log } from "./log";

/** Leitura e catálogo: resposta lenta vira erro de rede. */
const TIMEOUT_CONSULTA_MS = 12_000;
/**
 * Compra: um pouco mais de folga, mas MUITO abaixo dos 5 minutos em que o
 * cron considera um pedido "preso em CRIANDO". Sem timeout, o undici esperava
 * ~300s e a resposta tardia ressuscitava pedidos já estornados.
 */
const TIMEOUT_COMPRA_MS = 25_000;

/**
 * Cliente da API REST do meusms.com. Toda chamada passa por aqui pra que a
 * chave nunca chegue ao browser: as páginas são server components e o
 * polling do pedido usa o route handler em /api/pedidos/[id].
 */

export type Mensagem = {
  code: string | null;
  text: string | null;
  sender: string | null;
  received_at: string | null;
};

export type Pedido = {
  id: number;
  product: string;
  phone: string;
  country: string | null;
  operator: string | null;
  price: string;
  status: string;
  messages: Mensagem[];
  awaiting_resend?: boolean;
  server: number;
  created_at: string;
  expires: string | null;
  provider_order_id?: string | null;
};

export type Saldo = {
  balance: string;
  frozen: string;
  currency: string;
};

export type Servico = {
  product: string;
  price: string;
  count: number;
  rate: number | null;
  countries: string[];
};

export type PaisDoServico = {
  country: string;
  price: string;
  count: number;
};

export type NovoPedido = {
  product: string;
  server?: Servidor;
  country?: string;
  operator?: string;
  ddd?: number;
};

/** Erro já traduzido, pronto pra ser mostrado na interface. */
export class ErroMeuSms extends Error {
  readonly status: number;
  readonly codigo: CodigoErro;

  constructor(mensagem: string, status: number, codigo: CodigoErro) {
    super(mensagem);
    this.name = "ErroMeuSms";
    this.status = status;
    this.codigo = codigo;
  }
}

export type CodigoErro =
  | "sem_chave"
  | "chave_invalida"
  | "sem_saldo"
  | "nao_encontrado"
  | "requisicao_invalida"
  | "sem_numeros"
  | "limite_excedido"
  | "provedor_indisponivel"
  | "rede"
  | "timeout"
  | "resposta_invalida"
  | "desconhecido";

/**
 * Falha "ambígua": não sabemos se o fornecedor criou o pedido. Numa compra,
 * isso NÃO pode virar estorno imediato — o número pode existir e estar
 * cobrado lá. O pedido fica em CRIANDO e o cron reconcilia.
 */
export function falhaAmbigua(erro: unknown): boolean {
  return (
    erro instanceof ErroMeuSms &&
    (erro.codigo === "rede" ||
      erro.codigo === "timeout" ||
      erro.codigo === "resposta_invalida" ||
      erro.codigo === "provedor_indisponivel" ||
      (erro.codigo === "desconhecido" && erro.status >= 500))
  );
}

function traduzirStatus(status: number, detalhe: string | null): ErroMeuSms {
  const fallback = detalhe?.trim() || null;
  switch (status) {
    case 401:
      return new ErroMeuSms(
        fallback ?? "Chave da API inválida ou revogada. Confira em Configurações.",
        status,
        "chave_invalida",
      );
    case 402:
      return new ErroMeuSms(
        fallback ?? "Saldo insuficiente. Recarregue via Pix no painel do meusms.",
        status,
        "sem_saldo",
      );
    case 404:
      return new ErroMeuSms(
        fallback ?? "Não encontrado: serviço indisponível nesse servidor ou pedido inexistente.",
        status,
        "nao_encontrado",
      );
    case 400:
      return new ErroMeuSms(
        fallback ??
          "Requisição recusada: país não liberado, operadora fora da lista ou ação fora de hora.",
        status,
        "requisicao_invalida",
      );
    case 409:
      return new ErroMeuSms(
        fallback ?? "Sem números disponíveis nesse servidor agora. Tente outro servidor.",
        status,
        "sem_numeros",
      );
    case 422:
      return new ErroMeuSms(fallback ?? "Dados inválidos no pedido.", status, "requisicao_invalida");
    case 429:
      return new ErroMeuSms(
        fallback ?? "Limite de 500 compras por minuto atingido. Aguarde um instante.",
        status,
        "limite_excedido",
      );
    case 502:
      return new ErroMeuSms(
        fallback ?? "O provedor está indisponível no momento. Tente de novo.",
        status,
        "provedor_indisponivel",
      );
    default:
      return new ErroMeuSms(
        fallback ?? `Falha na API do meusms (HTTP ${status}).`,
        status,
        "desconhecido",
      );
  }
}

/** O campo `detail` pode vir como string ou como lista (erros do 422). */
function extrairDetalhe(corpo: unknown): string | null {
  if (!corpo || typeof corpo !== "object") return null;
  const detail = (corpo as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const partes = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return null;
      })
      .filter(Boolean);
    if (partes.length) return partes.join("; ");
  }
  return null;
}

type Opcoes = {
  metodo?: "GET" | "POST";
  corpo?: unknown;
  /** Consultas podem ser cacheadas pelo Next; mutações, nunca. */
  revalidar?: number | false;
  timeoutMs?: number;
};

async function chamar<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { metodo = "GET", corpo, revalidar = false, timeoutMs = TIMEOUT_CONSULTA_MS } = opcoes;

  const apiKey = await obterApiKey();
  if (!apiKey) {
    throw new ErroMeuSms(
      "Nenhuma chave da API configurada. Cole a sua em Configurações.",
      0,
      "sem_chave",
    );
  }

  const cabecalhos: Record<string, string> = { "X-Api-Key": apiKey };
  if (corpo !== undefined) cabecalhos["Content-Type"] = "application/json";

  let resposta: Response;
  try {
    resposta = await fetch(`${API_BASE}${caminho}`, {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(timeoutMs),
      ...(revalidar === false ? { cache: "no-store" as const } : { next: { revalidate: revalidar } }),
    });
  } catch (erro) {
    const timeout =
      erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError");
    log.warn("meusms.rede", { caminho: caminho.split("?")[0], metodo, timeout, erro });
    throw new ErroMeuSms(
      timeout
        ? `O fornecedor não respondeu em ${Math.round(timeoutMs / 1000)}s.`
        : `Falha de rede ao falar com o fornecedor (${erro instanceof Error ? erro.message : "erro"}).`,
      0,
      timeout ? "timeout" : "rede",
    );
  }

  const texto = await resposta.text();
  let dados: unknown = null;
  if (texto) {
    try {
      dados = JSON.parse(texto);
    } catch {
      dados = null;
    }
  }

  if (!resposta.ok) {
    const erro = traduzirStatus(
      resposta.status,
      extrairDetalhe(dados) ?? (dados ? null : texto.slice(0, 300)),
    );
    log.warn("meusms.http", {
      caminho: caminho.split("?")[0],
      metodo,
      status: resposta.status,
      codigo: erro.codigo,
      detalhe: erro.message,
    });
    throw erro;
  }

  return dados as T;
}

/** Valida a resposta contra um esquema; formato inesperado vira erro tipado. */
function validar<T>(esquema: z.ZodType<T>, dados: unknown, contexto: string): T {
  const r = esquema.safeParse(dados);
  if (!r.success) {
    log.error("meusms.resposta_invalida", {
      contexto,
      problemas: r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`),
    });
    throw new ErroMeuSms(`Resposta inesperada do fornecedor (${contexto}).`, 200, "resposta_invalida");
  }
  return r.data;
}

const textoOuNulo = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((v) => (v === undefined || v === null ? null : String(v)));

const esquemaMensagem = z.object({
  code: textoOuNulo,
  text: textoOuNulo,
  sender: textoOuNulo,
  received_at: textoOuNulo,
});

/** Data ISO válida ou null. Sem fuso explícito, tratamos como UTC. */
const dataOuNula = z
  .string()
  .nullable()
  .optional()
  .transform((v) => {
    if (!v) return null;
    const comFuso = /([zZ]|[+-]\d{2}:?\d{2})$/.test(v) ? v : `${v}Z`;
    const d = new Date(comFuso);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  });

const esquemaPedido = z.object({
  id: z.coerce.number().int().positive(),
  product: z.string(),
  phone: z.coerce.string(),
  country: z.string().nullable().optional().transform((v) => v ?? null),
  operator: z.string().nullable().optional().transform((v) => v ?? null),
  price: z.coerce.string(),
  status: z.string(),
  messages: z
    .array(esquemaMensagem)
    .nullable()
    .optional()
    .transform((v) => v ?? []),
  awaiting_resend: z.boolean().optional(),
  server: z.coerce.number().optional().default(0),
  created_at: z.string().optional().default(""),
  expires: dataOuNula,
  provider_order_id: z.string().nullable().optional(),
});

const esquemaServico = z.object({
  product: z.string(),
  price: z.coerce.string(),
  count: z.coerce.number().int().nonnegative().catch(0),
  rate: z.number().nullable().optional().transform((v) => v ?? null),
  countries: z.array(z.string()).optional().default([]),
});

const esquemaPais = z.object({
  country: z.string(),
  price: z.coerce.string(),
  count: z.coerce.number().int().nonnegative().catch(0),
});

const esquemaSaldo = z.object({
  balance: z.coerce.string(),
  frozen: z.coerce.string().optional().default("0"),
  currency: z.string().optional().default("BRL"),
});

export async function obterSaldo(): Promise<Saldo> {
  return validar(esquemaSaldo, await chamar<unknown>("/balance"), "saldo");
}

/**
 * Catálogo completo do fornecedor. Quem decide o que está à venda é a tabela
 * `PrecoServico` (ver `lib/precos.ts`) — aqui vem tudo, porque o admin precisa
 * ver o catálogo inteiro para precificar.
 */
export async function listarServicos(servidor: Servidor): Promise<Servico[]> {
  const dados = await chamar<unknown>(`/services?server=${servidor}`, { revalidar: 60 });
  const servicos = validar(z.array(esquemaServico), dados, "catálogo");
  return precoDoBrasil(servicos, servidor);
}

/**
 * Nos serviços com seleção de país, o `price` da lista não é o preço do
 * Brasil (ex.: Google no servidor 1 vem 0,34 na lista e 0,44 no Brasil, que é
 * o valor cobrado e o que aparece no painel do fornecedor). Para esses, troca
 * preço e estoque pelos do Brasil — assim loja, landing, API, admin e compra
 * usam o mesmo custo. São poucos serviços (3 no servidor 1), em paralelo e
 * com cache de 60s. Se a consulta falhar, mantém o preço da lista e
 * registra no log (o custo real da compra é gravado no pedido de qualquer jeito).
 */
async function precoDoBrasil(servicos: Servico[], servidor: Servidor): Promise<Servico[]> {
  const multi = servicos.filter((s) => s.countries.length > 1);
  if (multi.length === 0) return servicos;
  const brasil = new Map<string, { price: string; count: number }>();
  await Promise.all(
    multi.map(async (s) => {
      try {
        const paises = await listarPaisesDoServico(s.product, servidor);
        const br = paises.find((p) => p.country.toLowerCase() === "brazil");
        if (br) brasil.set(s.product, { price: br.price, count: br.count });
      } catch (erro) {
        log.warn("meusms.preco_brasil_falhou", { produto: s.product, servidor, erro });
      }
    }),
  );
  return servicos.map((s) => {
    const br = brasil.get(s.product);
    return br ? { ...s, price: br.price, count: br.count } : s;
  });
}

/**
 * Só responde pra serviços com mais de um país — nos outros a API devolve
 * 404, que aqui vira lista vazia (não é erro, é "só tem Brasil").
 */
export async function listarPaisesDoServico(
  produto: string,
  servidor: Servidor,
): Promise<PaisDoServico[]> {
  try {
    const dados = await chamar<unknown>(
      `/services/${encodeURIComponent(produto)}/countries?server=${servidor}`,
      { revalidar: 60 },
    );
    return validar(z.array(esquemaPais), dados, "países");
  } catch (erro) {
    if (erro instanceof ErroMeuSms && erro.codigo === "nao_encontrado") return [];
    throw erro;
  }
}

export async function criarPedido(dados: NovoPedido): Promise<Pedido> {
  const resposta = await chamar<unknown>("/orders", {
    metodo: "POST",
    corpo: dados,
    timeoutMs: TIMEOUT_COMPRA_MS,
  });
  return validar(esquemaPedido, resposta, "compra");
}

/** Pedidos mais recentes na conta do fornecedor (usado na reconciliação). */
export async function listarPedidos(limite = 50, deslocamento = 0): Promise<Pedido[]> {
  const params = new URLSearchParams({
    limit: String(Math.min(Math.max(limite, 1), 100)),
    offset: String(Math.max(deslocamento, 0)),
  });
  const dados = await chamar<unknown>(`/orders?${params}`);
  // A listagem pode vir como array puro ou envelopada.
  let lista: unknown = dados;
  if (dados && typeof dados === "object" && !Array.isArray(dados)) {
    const env = dados as { items?: unknown; results?: unknown; data?: unknown };
    lista = env.items ?? env.results ?? env.data ?? dados;
  }
  return validar(z.array(esquemaPedido), lista, "listagem");
}

export async function obterPedido(id: number): Promise<Pedido> {
  return validar(esquemaPedido, await chamar<unknown>(`/orders/${id}`), "pedido");
}

export type AcaoPedido = "finish" | "cancel" | "ban" | "resend" | "reuse";

export async function agirNoPedido(id: number, acao: AcaoPedido): Promise<void> {
  // A resposta varia por ação; quem chama ressincroniza com `obterPedido`.
  await chamar<unknown>(`/orders/${id}/${acao}`, { metodo: "POST" });
}

/**
 * Mensagem INTERNA (admin, log). Pode citar o fornecedor e detalhes técnicos.
 * Para o cliente final, use `mensagemPublica` de `pedidos.ts`.
 */
export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ErroMeuSms) return erro.message;
  if (erro instanceof Error) return erro.message;
  return "Erro inesperado.";
}
