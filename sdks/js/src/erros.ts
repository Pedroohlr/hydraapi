/**
 * Códigos de erro da API (estáveis — ramifique por eles, não pela mensagem).
 * Os três últimos são do próprio SDK: falha de rede, tempo esgotado e
 * resposta que não é JSON.
 */
export type CodigoErro =
  | "corpo_invalido"
  | "chave_idempotencia_invalida"
  | "nao_autenticado"
  | "saldo_insuficiente"
  | "conta_suspensa"
  | "permissao_negada"
  | "ip_nao_permitido"
  | "nao_encontrado"
  | "acao_nao_permitida"
  | "sem_estoque"
  | "preco_alterado"
  | "requisicao_em_andamento"
  | "parametro_invalido"
  | "produto_indisponivel"
  | "idempotencia_conflito"
  | "limite_requisicoes"
  | "limite_conta"
  | "limite_diario_atingido"
  | "erro_interno"
  | "indisponivel_temporariamente"
  | "erro_rede"
  | "tempo_esgotado"
  | "resposta_invalida";

/** Erro de uma chamada à API (envelope `{ ok: false, erro }`) ou de transporte. */
export class HydraError extends Error {
  /** Código estável (ex.: `saldo_insuficiente`). Pode vir um código novo que o SDK ainda não conhece. */
  readonly codigo: CodigoErro | (string & {});
  /** Status HTTP; 0 quando não houve resposta (rede/timeout). */
  readonly status: number;
  /** `request_id` da resposta — informe ao suporte. */
  readonly requestId: string | null;
  /** Campo que falhou na validação (erros 422). */
  readonly campo: string | null;
  /** Segundos sugeridos pelo header Retry-After (429/503). */
  readonly retryAfter: number | null;

  constructor(dados: {
    codigo: CodigoErro | (string & {});
    mensagem: string;
    status: number;
    requestId?: string | null;
    campo?: string | null;
    retryAfter?: number | null;
    cause?: unknown;
  }) {
    super(dados.mensagem);
    this.name = "HydraError";
    this.codigo = dados.codigo;
    this.status = dados.status;
    this.requestId = dados.requestId ?? null;
    this.campo = dados.campo ?? null;
    this.retryAfter = dados.retryAfter ?? null;
    if (dados.cause !== undefined) (this as { cause?: unknown }).cause = dados.cause;
  }
}

/** Assinatura de webhook ausente, inválida ou fora da tolerância de tempo. */
export class HydraWebhookError extends Error {
  readonly codigo: "assinatura_ausente" | "assinatura_invalida" | "timestamp_expirado" | "corpo_invalido";

  constructor(codigo: HydraWebhookError["codigo"], mensagem: string) {
    super(mensagem);
    this.name = "HydraWebhookError";
    this.codigo = codigo;
  }
}

/** Lê `Retry-After` (segundos ou data HTTP). */
export function lerRetryAfter(valor: string | null): number | null {
  if (!valor) return null;
  const s = Number(valor);
  if (Number.isFinite(s) && s >= 0) return s;
  const data = Date.parse(valor);
  if (Number.isNaN(data)) return null;
  return Math.max(0, Math.ceil((data - Date.now()) / 1000));
}

/** Monta o `HydraError` a partir de uma resposta não-2xx (corpo já lido como texto). */
export function erroDaResposta(status: number, texto: string, cabecalhos: Headers): HydraError {
  const retryAfter = lerRetryAfter(cabecalhos.get("retry-after"));
  const requestIdHeader = cabecalhos.get("x-request-id");
  let corpo: unknown = null;
  try {
    corpo = texto ? JSON.parse(texto) : null;
  } catch {
    corpo = null;
  }
  const erro =
    corpo && typeof corpo === "object" && "erro" in corpo
      ? ((corpo as { erro: unknown }).erro as Record<string, unknown> | null)
      : null;
  if (erro && typeof erro === "object" && typeof erro.codigo === "string") {
    return new HydraError({
      codigo: erro.codigo,
      mensagem: typeof erro.mensagem === "string" ? erro.mensagem : `Erro ${status}`,
      status,
      requestId: typeof erro.request_id === "string" ? erro.request_id : requestIdHeader,
      campo: typeof erro.campo === "string" ? erro.campo : null,
      retryAfter,
    });
  }
  return new HydraError({
    codigo: status >= 500 ? "erro_interno" : "resposta_invalida",
    mensagem: `Resposta inesperada da API (HTTP ${status}).`,
    status,
    requestId: requestIdHeader,
    retryAfter,
  });
}
