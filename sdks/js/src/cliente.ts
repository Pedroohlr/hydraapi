import { HydraError, erroDaResposta } from "./erros.js";
import { uuid } from "./cripto.js";
import type {
  AcaoNumero,
  Catalogo,
  Lancamento,
  ModoChave,
  Numero,
  OpcoesAguardar,
  OpcoesCompra,
  Pagina,
  Paginacao,
  ParamsCatalogo,
  ParamsComprar,
  ParamsExtrato,
  ParamsListarNumeros,
  Saldo,
} from "./tipos.js";

export const VERSAO = "0.1.0";
export const URL_PADRAO = "https://api.hydrapi.store/v1";

export interface OpcoesHydra {
  /** Chave `hyd_live_...` (produção) ou `hyd_test_...` (sandbox). */
  apiKey: string;
  /** Padrão: https://api.hydrapi.store/v1 */
  baseUrl?: string;
  /** Tempo máximo por requisição (padrão 30 s). */
  timeoutMs?: number;
  /** Novas tentativas em 429/5xx/falha de rede (padrão 2). */
  maxRetries?: number;
  /** `fetch` alternativo (testes, proxies). Padrão: `globalThis.fetch`. */
  fetch?: typeof fetch;
}

type Query = Record<string, string | number | string[] | undefined>;

interface Requisicao {
  metodo: "GET" | "POST";
  caminho: string;
  query?: Query;
  corpo?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

type Envelope<T> = { ok: true; data: T; paginacao?: Paginacao };

const STATUS_REPETIVEIS = new Set([500, 502, 503, 504]);

function esperar(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    if (signal?.aborted) return rejeitar(signal.reason ?? new Error("Abortado"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", aoAbortar);
      resolver();
    }, ms);
    function aoAbortar() {
      clearTimeout(timer);
      rejeitar(signal?.reason ?? new Error("Abortado"));
    }
    signal?.addEventListener("abort", aoAbortar, { once: true });
  });
}

function montarQuery(q: Query | undefined): string {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === "") continue;
    p.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * Cliente da API da Hydra. Sem dependências: usa o `fetch` global
 * (Node 18+, navegadores, Deno, Bun, edge).
 *
 * ```ts
 * const hydra = new Hydra({ apiKey: process.env.HYDRA_API_KEY! });
 * const numero = await hydra.numeros.comprar({ produto: "whatsapp", servidor: 1 });
 * const comSms = await hydra.numeros.aguardarSms(numero.id);
 * ```
 */
export class Hydra {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  /** "teste" para chaves `hyd_test_` (sandbox), "live" para as demais. */
  readonly modo: ModoChave;
  readonly numeros: Numeros;

  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(opcoes: OpcoesHydra) {
    if (!opcoes || typeof opcoes.apiKey !== "string" || !opcoes.apiKey.trim()) {
      throw new TypeError("Informe a apiKey (hyd_live_... ou hyd_test_...).");
    }
    this.#apiKey = opcoes.apiKey.trim();
    this.baseUrl = (opcoes.baseUrl ?? URL_PADRAO).replace(/\/+$/, "");
    this.timeoutMs = opcoes.timeoutMs ?? 30_000;
    this.maxRetries = Math.max(0, opcoes.maxRetries ?? 2);
    this.modo = this.#apiKey.startsWith("hyd_test_") ? "teste" : "live";
    const f = opcoes.fetch ?? globalThis.fetch;
    if (typeof f !== "function") throw new TypeError("fetch indisponível: use Node 18+ ou passe a opção `fetch`.");
    this.#fetch = f.bind(globalThis);
    this.numeros = new Numeros(this);
  }

  /** Saldo da carteira em centavos (fixo em R$ 1.000,00 no sandbox). */
  async saldo(): Promise<Saldo> {
    return (await this.requisitar<Saldo>({ metodo: "GET", caminho: "/saldo" })).data;
  }

  /** Serviços à venda num servidor, com preço e estoque. Preço em outro país exige `produto`. */
  async catalogo(params: ParamsCatalogo = {}): Promise<Catalogo> {
    return (await this.requisitar<Catalogo>({ metodo: "GET", caminho: "/catalogo", query: { ...params } })).data;
  }

  /** Uma página do extrato da carteira (mais recente primeiro). */
  async extrato(params: ParamsExtrato = {}): Promise<Pagina<Lancamento>> {
    return this.pagina<Lancamento>("/extrato", { ...params });
  }

  /** Percorre todo o extrato, página por página: `for await (const l of hydra.extratoTodos())`. */
  extratoTodos(params: Omit<ParamsExtrato, "cursor"> = {}): AsyncIterableIterator<Lancamento> {
    return this.iterar<Lancamento>("/extrato", { ...params });
  }

  /* ------------------------------------------------------------ internos */

  /** @internal */
  async pagina<T>(caminho: string, query: Query): Promise<Pagina<T>> {
    const r = await this.requisitar<T[]>({ metodo: "GET", caminho, query });
    return {
      data: r.data,
      paginacao: r.paginacao ?? { limite: r.data.length, tem_mais: false, proximo_cursor: null },
    };
  }

  /** @internal */
  async *iterar<T>(caminho: string, query: Query): AsyncIterableIterator<T> {
    let cursor: string | undefined;
    do {
      const p = await this.pagina<T>(caminho, { ...query, cursor });
      for (const item of p.data) yield item;
      cursor = p.paginacao.tem_mais && p.paginacao.proximo_cursor ? p.paginacao.proximo_cursor : undefined;
    } while (cursor);
  }

  /**
   * Faz a chamada com timeout e novas tentativas. Repete em falha de rede,
   * 429 `limite_requisicoes`, 409 `requisicao_em_andamento` e 5xx — exceto
   * POST sem Idempotency-Key, que só repete quando o servidor garantidamente
   * não executou (429 de limite de taxa).
   * @internal
   */
  async requisitar<T>(req: Requisicao): Promise<Envelope<T>> {
    const url = `${this.baseUrl}${req.caminho}${montarQuery(req.query)}`;
    const seguroRepetir = req.metodo === "GET" || Boolean(req.idempotencyKey);
    const cabecalhos: Record<string, string> = { "X-Api-Key": this.#apiKey, Accept: "application/json" };
    if (req.corpo !== undefined) cabecalhos["Content-Type"] = "application/json";
    if (req.idempotencyKey) cabecalhos["Idempotency-Key"] = req.idempotencyKey;
    const corpo = req.corpo === undefined ? undefined : JSON.stringify(req.corpo);

    for (let tentativa = 0; ; tentativa++) {
      const r = await this.#tentar<T>(url, req, cabecalhos, corpo);
      if (r.ok) return r.envelope;
      const { erro } = r;
      const repetivel =
        erro.status === 0
          ? seguroRepetir
          : erro.codigo === "limite_requisicoes" ||
            (seguroRepetir && (STATUS_REPETIVEIS.has(erro.status) || erro.codigo === "requisicao_em_andamento"));
      if (!repetivel || tentativa >= this.maxRetries) throw erro;

      const base = Math.min(8_000, 500 * 2 ** tentativa);
      const espera =
        erro.retryAfter !== null ? Math.min(60_000, erro.retryAfter * 1000) : base / 2 + Math.random() * (base / 2);
      await esperar(espera, req.signal);
    }
  }

  /** Uma tentativa: devolve o envelope ou o erro (sem decidir se repete). */
  async #tentar<T>(
    url: string,
    req: Requisicao,
    cabecalhos: Record<string, string>,
    corpo: string | undefined,
  ): Promise<{ ok: true; envelope: Envelope<T> } | { ok: false; erro: HydraError }> {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), this.timeoutMs);
    const repassar = () => controle.abort();
    req.signal?.addEventListener("abort", repassar, { once: true });

    let resposta: Response;
    let texto: string;
    try {
      resposta = await this.#fetch(url, { method: req.metodo, headers: cabecalhos, body: corpo, signal: controle.signal });
      texto = await resposta.text();
    } catch (e) {
      // Cancelado por quem chamou: propaga o motivo, sem repetir.
      if (req.signal?.aborted) throw req.signal.reason ?? e;
      const timeout = controle.signal.aborted;
      return {
        ok: false,
        erro: new HydraError({
          codigo: timeout ? "tempo_esgotado" : "erro_rede",
          mensagem: timeout
            ? `A API não respondeu em ${Math.round(this.timeoutMs / 1000)} s.`
            : `Falha de rede ao chamar a API: ${e instanceof Error ? e.message : String(e)}`,
          status: 0,
          cause: e,
        }),
      };
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener("abort", repassar);
    }

    if (!resposta.ok) return { ok: false, erro: erroDaResposta(resposta.status, texto, resposta.headers) };
    try {
      const json = JSON.parse(texto) as Envelope<T>;
      if (json && json.ok === true) return { ok: true, envelope: json };
    } catch {
      // segue para o erro abaixo
    }
    // 2xx que não é o envelope esperado: não repete (pode ter sido executado).
    throw new HydraError({
      codigo: "resposta_invalida",
      mensagem: `Resposta inesperada da API (HTTP ${resposta.status}).`,
      status: resposta.status,
      requestId: resposta.headers.get("x-request-id"),
    });
  }
}

/** Operações em números virtuais: `hydra.numeros.*`. */
export class Numeros {
  readonly #c: Hydra;

  constructor(cliente: Hydra) {
    this.#c = cliente;
  }

  /** Uma página dos seus números (mais recente primeiro). Estado local, sem consultar a rede. */
  listar(params: ParamsListarNumeros = {}): Promise<Pagina<Numero>> {
    return this.#c.pagina<Numero>("/numeros", { ...params });
  }

  /** Percorre todos os números: `for await (const n of hydra.numeros.listarTodos({ status: "RECEBIDO" }))`. */
  listarTodos(params: Omit<ParamsListarNumeros, "cursor"> = {}): AsyncIterableIterator<Numero> {
    return this.#c.iterar<Numero>("/numeros", { ...params });
  }

  /**
   * Compra um número. Sempre envia `Idempotency-Key` (gerada se você não
   * passar), então novas tentativas automáticas nunca compram duas vezes.
   * Para repetir a compra com segurança depois de um erro seu (ex.: processo
   * reiniciou), guarde e reutilize a mesma chave.
   */
  async comprar(params: ParamsComprar, opcoes: OpcoesCompra = {}): Promise<Numero> {
    const idempotencyKey = opcoes.idempotencyKey ?? (await uuid());
    const r = await this.#c.requisitar<Numero>({ metodo: "POST", caminho: "/numeros", corpo: params, idempotencyKey });
    return r.data;
  }

  /** Estado atual do número, com o SMS se já chegou. */
  async obter(id: string): Promise<Numero> {
    return (await this.#c.requisitar<Numero>({ metodo: "GET", caminho: `/numeros/${encodeURIComponent(id)}` })).data;
  }

  /** Executa uma ação no número. */
  async acao(id: string, acao: AcaoNumero): Promise<Numero> {
    const r = await this.#c.requisitar<Numero>({
      metodo: "POST",
      caminho: `/numeros/${encodeURIComponent(id)}/acoes`,
      corpo: { acao },
    });
    return r.data;
  }

  /** Conclui (já usou o código). */
  concluir(id: string): Promise<Numero> {
    return this.acao(id, "finish");
  }

  /** Cancela; sem SMS recebido, o valor volta para o saldo. */
  cancelar(id: string): Promise<Numero> {
    return this.acao(id, "cancel");
  }

  /** Reporta número com problema (já usado/bloqueado no serviço). */
  banir(id: string): Promise<Numero> {
    return this.acao(id, "ban");
  }

  /** Pede outro SMS no mesmo número. */
  reenviar(id: string): Promise<Numero> {
    return this.acao(id, "resend");
  }

  /**
   * Consulta o número até chegar um SMS ou ele encerrar (expirado, cancelado,
   * estornado…). Devolve o último estado: confira `recebeu_sms`/`mensagens`.
   * Lança `HydraError` com código `tempo_esgotado` se passar de `timeoutMs`.
   *
   * Em produção, prefira webhooks (`numero.sms_recebido`) a polling.
   */
  async aguardarSms(id: string, opcoes: OpcoesAguardar = {}): Promise<Numero> {
    const limite = Date.now() + (opcoes.timeoutMs ?? 20 * 60_000);
    const intervalo = Math.max(1_000, opcoes.intervaloMs ?? 5_000);
    for (;;) {
      const n = await this.obter(id);
      if (n.recebeu_sms || n.mensagens.length > 0 || n.encerrado) return n;
      const resta = limite - Date.now();
      if (resta <= 0) {
        throw new HydraError({
          codigo: "tempo_esgotado",
          mensagem: "Nenhum SMS chegou dentro do tempo de espera.",
          status: 0,
        });
      }
      await esperar(Math.min(intervalo, resta), opcoes.signal);
    }
  }
}
