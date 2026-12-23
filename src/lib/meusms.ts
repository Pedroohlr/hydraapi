import "server-only";
import { API_BASE, obterApiKey } from "./config";
import type { Servidor } from "./dominio";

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
  | "desconhecido";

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
};

async function chamar<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { metodo = "GET", corpo, revalidar = false } = opcoes;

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
      ...(revalidar === false ? { cache: "no-store" as const } : { next: { revalidate: revalidar } }),
    });
  } catch (erro) {
    throw new ErroMeuSms(
      `Não foi possível falar com ${API_BASE}. Verifique sua conexão. (${
        erro instanceof Error ? erro.message : "erro de rede"
      })`,
      0,
      "rede",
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
    throw traduzirStatus(resposta.status, extrairDetalhe(dados) ?? (dados ? null : texto));
  }

  return dados as T;
}

export function obterSaldo(): Promise<Saldo> {
  return chamar<Saldo>("/balance");
}

/**
 * Catálogo completo do fornecedor. Quem decide o que está à venda é a tabela
 * `PrecoServico` (ver `lib/precos.ts`) — aqui vem tudo, porque o admin precisa
 * ver o catálogo inteiro para precificar.
 */
export function listarServicos(servidor: Servidor): Promise<Servico[]> {
  return chamar<Servico[]>(`/services?server=${servidor}`, { revalidar: 60 });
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
    return await chamar<PaisDoServico[]>(
      `/services/${encodeURIComponent(produto)}/countries?server=${servidor}`,
      { revalidar: 60 },
    );
  } catch (erro) {
    if (erro instanceof ErroMeuSms && erro.codigo === "nao_encontrado") return [];
    throw erro;
  }
}

export function criarPedido(dados: NovoPedido): Promise<Pedido> {
  return chamar<Pedido>("/orders", { metodo: "POST", corpo: dados });
}

export function listarPedidos(limite = 50, deslocamento = 0): Promise<Pedido[]> {
  const params = new URLSearchParams({
    limit: String(Math.min(Math.max(limite, 1), 100)),
    offset: String(Math.max(deslocamento, 0)),
  });
  return chamar<Pedido[]>(`/orders?${params}`);
}

export function obterPedido(id: number): Promise<Pedido> {
  return chamar<Pedido>(`/orders/${id}`);
}

export type AcaoPedido = "finish" | "cancel" | "ban" | "resend" | "reuse";

export function agirNoPedido(id: number, acao: AcaoPedido): Promise<Pedido> {
  return chamar<Pedido>(`/orders/${id}/${acao}`, { metodo: "POST" });
}

/** Converte qualquer exceção numa mensagem que pode ir pra tela. */
export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ErroMeuSms) return erro.message;
  if (erro instanceof Error) return erro.message;
  return "Erro inesperado.";
}
