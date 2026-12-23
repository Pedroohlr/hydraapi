import "server-only";
/**
 * Cliente da API do Webshare (proxy.webshare.io/api/v2). Cada cliente nosso
 * vira um sub-usuário lá — ao contrário do meusms, aqui a credencial
 * (usuário/senha) é isolada por sub-usuário, e o limite de banda (`proxy_limit`,
 * em GB) é imposto pelo próprio Webshare: estourou, a conexão é recusada.
 * Fluxo: criarSubUsuario (1ª compra) ou atualizarLimiteSubUsuario (recompra,
 * soma GB no limite existente) → obterConfigProxy busca usuário/senha pra
 * mostrar ao cliente.
 */

const API_BASE = "https://proxy.webshare.io/api/v2";
export const GATEWAY_ROTATIVO = { host: "p.webshare.io", porta: 80 };

export class ErroWebshare extends Error {
  readonly status: number;

  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.name = "ErroWebshare";
    this.status = status;
  }
}

function obterApiKey(): string {
  const chave = process.env.WEBSHARE_API_KEY?.trim();
  if (!chave) {
    throw new ErroWebshare("Nenhuma chave do Webshare configurada (WEBSHARE_API_KEY no .env).", 0);
  }
  return chave;
}

export function webshareConfigurado(): boolean {
  return Boolean(process.env.WEBSHARE_API_KEY?.trim());
}

type Opcoes = {
  metodo?: "GET" | "POST" | "PATCH" | "DELETE";
  corpo?: unknown;
  /** Pra falar como um sub-usuário específico (header X-Subuser). */
  comoSubUsuario?: number;
};

/**
 * O corpo de erro do Webshare varia por endpoint: `{"detail": "..."}` em
 * alguns, `{"non_field_errors": [{"message": "..."}]}` em outros (ex.: limite
 * de sub-usuário estourado), ou validação por campo
 * `{"campo": ["mensagem"]}`. Sem isso, o JSON cru vazava direto pro cliente.
 */
function extrairDetalhe(dados: unknown): string | null {
  if (!dados || typeof dados !== "object") return null;
  const corpo = dados as Record<string, unknown>;

  if (typeof corpo.detail === "string") return corpo.detail;

  if (Array.isArray(corpo.non_field_errors) && corpo.non_field_errors.length > 0) {
    const partes = corpo.non_field_errors.map((item) =>
      item && typeof item === "object" && "message" in item
        ? String((item as { message: unknown }).message)
        : String(item),
    );
    return partes.join("; ");
  }

  const porCampo = Object.entries(corpo).flatMap(([campo, valor]) => {
    if (Array.isArray(valor)) return [`${campo}: ${valor.join(", ")}`];
    if (typeof valor === "string") return [`${campo}: ${valor}`];
    return [];
  });
  if (porCampo.length > 0) return porCampo.join(" · ");

  return null;
}

async function chamar<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { metodo = "GET", corpo, comoSubUsuario } = opcoes;

  const cabecalhos: Record<string, string> = { Authorization: `Token ${obterApiKey()}` };
  if (corpo !== undefined) cabecalhos["Content-Type"] = "application/json";
  if (comoSubUsuario !== undefined) cabecalhos["X-Subuser"] = String(comoSubUsuario);

  let resposta: Response;
  try {
    resposta = await fetch(`${API_BASE}${caminho}`, {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      cache: "no-store",
    });
  } catch (erro) {
    throw new ErroWebshare(
      `Não foi possível falar com o Webshare. (${erro instanceof Error ? erro.message : "erro de rede"})`,
      0,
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
    throw new ErroWebshare(extrairDetalhe(dados) ?? texto ?? `HTTP ${resposta.status}`, resposta.status);
  }

  return dados as T;
}

export type EstatisticasSubUsuario = {
  /// Unidade não documentada explicitamente neste campo — mesma convenção do
  /// endpoint /public/usage da família de APIs do fornecedor: MB.
  bandwidth_projected: number;
  bandwidth_total: number;
  bandwidth_average: number;
  requests_total: number;
  requests_successful: number;
  requests_failed: number;
  error_reasons: Array<{
    reason: string;
    type: string;
    how_to_fix: string;
    http_status: number;
    count: number;
  }>;
  countries_used: Record<string, number>;
  number_of_proxies_used: number;
  protocols_used: Record<string, number>;
  average_concurrency: number;
  average_rps: number;
  last_request_sent_at: string | null;
};

export type SubUsuario = {
  id: number;
  label: string;
  proxy_countries: Record<string, number> | null;
  proxy_limit: number;
  max_thread_count: number;
  aggregate_stats: EstatisticasSubUsuario;
  stats_start_date: string;
  stats_end_date: string;
  created_at: string;
  updated_at: string;
};

export type ConfigProxy = {
  username: string;
  password: string;
  countries: Record<string, number>;
  available_countries: Record<string, number>;
};

/** Primeira compra de um usuário: cria o sub-usuário já com o limite inicial. */
export function criarSubUsuario(dados: {
  label: string;
  proxyLimitGb: number;
}): Promise<SubUsuario> {
  return chamar<SubUsuario>("/subuser/", {
    metodo: "POST",
    corpo: { label: dados.label, proxy_limit: dados.proxyLimitGb, max_thread_count: 100 },
  });
}

/** Recompra: soma GB no limite de um sub-usuário que já existe. */
export function atualizarLimiteSubUsuario(id: number, proxyLimitGb: number): Promise<SubUsuario> {
  return chamar<SubUsuario>(`/subuser/${id}/`, {
    metodo: "PATCH",
    corpo: { proxy_limit: proxyLimitGb },
  });
}

export function obterSubUsuario(id: number): Promise<SubUsuario> {
  return chamar<SubUsuario>(`/subuser/${id}/`);
}

export function apagarSubUsuario(id: number): Promise<void> {
  return chamar<void>(`/subuser/${id}/`, { metodo: "DELETE" });
}

/** Usuário/senha e países liberados daquele sub-usuário específico. */
export function obterConfigProxy(subUsuarioId: number): Promise<ConfigProxy> {
  return chamar<ConfigProxy>("/proxy/config/", { comoSubUsuario: subUsuarioId });
}

/**
 * Monta a string de conexão pro cliente usar. `-country-XX` no username
 * direciona o país quando a conta tem mais de um liberado — formato do
 * Webshare pra targeting embutido no username do gateway rotativo.
 */
export function montarConexao(
  config: Pick<ConfigProxy, "username" | "password">,
  pais?: string,
): { host: string; porta: number; usuario: string; senha: string } {
  const usuario = pais ? `${config.username}-country-${pais.toLowerCase()}` : config.username;
  return {
    host: GATEWAY_ROTATIVO.host,
    porta: GATEWAY_ROTATIVO.porta,
    usuario,
    senha: config.password,
  };
}

export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ErroWebshare) return erro.message;
  if (erro instanceof Error) return erro.message;
  return "Erro inesperado.";
}
