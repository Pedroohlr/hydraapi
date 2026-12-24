import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Lancamento, Pedido, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { autenticarApiKey, ipPermitido, type ChaveAutenticada, type Escopo } from "./chave-api";
import { cabecalhosLimite, consumirLimite } from "./limite-taxa";
import { log } from "./log";
import { ErroApi, corpoErro } from "./erros-api";
import { cancelavelEm, nomeServico, rotuloServidor } from "./dominio";
import { pedidoAtivo, pedidoEncerrado } from "./pedidos";
import type { Mensagem } from "./meusms";

/**
 * Infraestrutura comum a toda rota de `/api/v1`:
 * - `X-Request-Id` em toda resposta (e `request_id` no corpo dos erros);
 * - limite por IP ANTES da autenticação (protege o banco e barra força bruta
 *   de chaves) e limite por `usuario:rota` depois, com headers X-RateLimit-*;
 * - envelope de erro único (`ErroApi`) e 500 que nunca vaza mensagem interna;
 * - serialização única dos recursos (snake_case, centavos + moeda, ISO 8601).
 */

/* ------------------------------------------------------------------ limites */

export type LimiteRota = { rota: string; max: number; janelaMs: number; escopo: Escopo };

const MINUTO = 60_000;

/** Limites por conta e por rota. A documentação e o OpenAPI leem daqui. */
export const LIMITES_API = {
  saldo: { rota: "GET /saldo", max: 120, janelaMs: MINUTO, escopo: "leitura" },
  catalogo: { rota: "GET /catalogo", max: 60, janelaMs: MINUTO, escopo: "leitura" },
  extrato: { rota: "GET /extrato", max: 60, janelaMs: MINUTO, escopo: "leitura" },
  listarNumeros: { rota: "GET /numeros", max: 60, janelaMs: MINUTO, escopo: "leitura" },
  comprarNumero: { rota: "POST /numeros", max: 30, janelaMs: MINUTO, escopo: "compra" },
  consultarNumero: { rota: "GET /numeros/:id", max: 120, janelaMs: MINUTO, escopo: "leitura" },
  acaoNumero: { rota: "POST /numeros/:id/acoes", max: 60, janelaMs: MINUTO, escopo: "compra" },
} as const satisfies Record<string, LimiteRota>;

/** Teto por IP, somando todas as rotas, antes de olhar a chave. */
export const LIMITE_POR_IP = { max: 600, janelaMs: MINUTO };

/** Tentativas com chave inválida por IP antes de bloquear temporariamente. */
export const LIMITE_FALHAS_AUTH = { max: 20, janelaMs: 10 * MINUTO };

/* ------------------------------------------------------------------ wrapper */

export type ContextoApi = { usuario: Usuario; requestId: string; chave: ChaveAutenticada; teste: boolean };

export function gerarRequestId(): string {
  return "req_" + randomBytes(12).toString("base64url");
}

/** Mesmo critério de `ipCliente` (auth.ts): IP_HEADER, depois X-Forwarded-For. */
function ipDoCliente(req: Request): string {
  const preferido = process.env.IP_HEADER?.trim().toLowerCase();
  if (preferido) {
    const v = req.headers.get(preferido)?.split(",")[0]?.trim();
    if (v) return v.slice(0, 64);
  }
  const encaminhado = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (encaminhado || req.headers.get("x-real-ip")?.trim() || "desconhecido").slice(0, 64);
}

/** Consulta o contador de falhas sem incrementar. */
async function falhasDeAuthExcedidas(ip: string): Promise<number | null> {
  const registro = await prisma.limiteTaxa.findUnique({ where: { chave: `api:auth-falha:${ip}` } });
  if (!registro) return null;
  const restanteMs = registro.expiraEm.getTime() - Date.now();
  if (restanteMs <= 0 || registro.contagem < LIMITE_FALHAS_AUTH.max) return null;
  return Math.max(1, Math.ceil(restanteMs / 1000));
}

/**
 * Porta de entrada de toda rota autenticada. O `handler` devolve a resposta
 * de sucesso ou lança `ErroApi`; qualquer outra exceção vira 500 genérico.
 */
export async function comApiPublica(
  req: Request,
  limite: LimiteRota,
  handler: (ctx: ContextoApi) => Promise<Response>,
): Promise<Response> {
  const requestId = gerarRequestId();
  const inicio = Date.now();
  let usuarioId: string | undefined;
  let modo: "live" | "teste" | undefined;
  let cabecalhos: Record<string, string> = {};
  let resposta: Response;

  try {
    const ip = ipDoCliente(req);

    const porIp = await consumirLimite(`api:ip:${ip}`, LIMITE_POR_IP.max, LIMITE_POR_IP.janelaMs);
    if (porIp.excedeu) {
      throw new ErroApi("limite_requisicoes", undefined, { cabecalhos: cabecalhosLimite(porIp) });
    }

    const bloqueioIp = await falhasDeAuthExcedidas(ip);
    if (bloqueioIp) {
      throw new ErroApi(
        "limite_requisicoes",
        "Muitas tentativas com chave inválida a partir deste endereço. Aguarde alguns minutos.",
        { cabecalhos: { "Retry-After": String(bloqueioIp) } },
      );
    }

    const auth = await autenticarApiKey(req);
    if (!auth) {
      await consumirLimite(
        `api:auth-falha:${ip}`,
        LIMITE_FALHAS_AUTH.max,
        LIMITE_FALHAS_AUTH.janelaMs,
      ).catch(() => undefined);
      throw new ErroApi("nao_autenticado", undefined, {
        cabecalhos: { "WWW-Authenticate": 'ApiKey header="X-Api-Key"' },
      });
    }
    const { usuario, chave } = auth;
    usuarioId = usuario.id;
    modo = chave.modo === "TESTE" ? "teste" : "live";

    if (!ipPermitido(ip, chave.ipsPermitidos)) {
      throw new ErroApi("ip_nao_permitido", `Esta chave de API não aceita requisições do IP ${ip}.`);
    }
    if (!chave.escopos.includes(limite.escopo)) {
      throw new ErroApi(
        "permissao_negada",
        limite.escopo === "compra"
          ? "Esta chave é só de leitura: não pode comprar nem agir em números."
          : "Esta chave não tem permissão de leitura.",
      );
    }

    const porRota = await consumirLimite(`api:${usuario.id}:${limite.rota}`, limite.max, limite.janelaMs);
    cabecalhos = cabecalhosLimite(porRota);
    if (porRota.excedeu) throw new ErroApi("limite_requisicoes");

    resposta = await handler({ usuario, requestId, chave, teste: chave.modo === "TESTE" });
  } catch (erro) {
    resposta = respostaDeErro(erro, requestId, { rota: limite.rota, usuarioId });
  }

  for (const [k, v] of Object.entries(cabecalhos)) {
    if (!resposta.headers.has(k)) resposta.headers.set(k, v);
  }
  resposta.headers.set("X-Request-Id", requestId);
  if (modo) resposta.headers.set("Hydra-Mode", modo);
  resposta.headers.set("Cache-Control", "no-store");

  const dados = {
    request_id: requestId,
    rota: limite.rota,
    status: resposta.status,
    ms: Date.now() - inicio,
    usuario_id: usuarioId,
  };
  if (resposta.status >= 500) log.warn("api.resposta", dados);
  else log.info("api.resposta", dados);

  return resposta;
}

/** Converte qualquer erro no envelope padrão. Só `ErroApi` mostra mensagem. */
export function respostaDeErro(
  erro: unknown,
  requestId: string,
  contexto: { rota: string; usuarioId?: string },
): Response {
  if (erro instanceof ErroApi) {
    return Response.json(corpoErro(erro.codigo, erro.message, requestId, erro.campo), {
      status: erro.status,
      headers: erro.cabecalhos,
    });
  }
  log.error("api.erro_interno", {
    request_id: requestId,
    rota: contexto.rota,
    usuario_id: contexto.usuarioId,
    erro,
  });
  const e = new ErroApi("erro_interno");
  return Response.json(corpoErro(e.codigo, e.message, requestId), { status: 500 });
}

/** Resposta de sucesso no envelope padrão. */
export function respostaOk(
  dados: unknown,
  init?: { status?: number; headers?: Record<string, string>; paginacao?: Paginacao },
): Response {
  return Response.json(
    { ok: true, data: dados, ...(init?.paginacao ? { paginacao: init.paginacao } : {}) },
    { status: init?.status ?? 200, headers: init?.headers },
  );
}

/* ------------------------------------------------------------------ entrada */

const MENSAGENS_PT = z.locales.ptBR().localeError;

/** Valida com mensagens em português; o primeiro problema vira 422 com `campo`. */
export function validar<T extends z.ZodType>(esquema: T, entrada: unknown): z.output<T> {
  const r = esquema.safeParse(entrada, { error: MENSAGENS_PT });
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  let campo = issue.path.map(String).join(".");
  if (issue.code === "unrecognized_keys" && issue.keys.length) {
    campo = issue.keys[0]!;
    throw new ErroApi("parametro_invalido", `Campo desconhecido: "${campo}".`, { campo });
  }
  throw new ErroApi("parametro_invalido", issue.message, campo ? { campo } : undefined);
}

/** Lê o corpo JSON; ausente ou malformado → 400 `corpo_invalido`. */
export async function lerJson(req: Request): Promise<unknown> {
  const texto = await req.text().catch(() => "");
  if (!texto.trim()) throw new ErroApi("corpo_invalido", "Envie um corpo JSON.");
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErroApi("corpo_invalido");
  }
}

/** Query string como objeto (só a primeira ocorrência de cada chave). */
export function lerQuery(req: Request): Record<string, string> {
  const params = new URL(req.url).searchParams;
  const obj: Record<string, string> = {};
  for (const [k, v] of params) if (!(k in obj)) obj[k] = v;
  return obj;
}

/* ------------------------------------------------------------------ paginação */

export type Paginacao = { limite: number; tem_mais: boolean; proximo_cursor: string | null };

export const LIMITE_PAGINA_PADRAO = 20;
export const LIMITE_PAGINA_MAX = 100;

export const esquemaLimitePagina = z.coerce
  .number()
  .int("limite deve ser um número inteiro.")
  .min(1, "limite deve ser no mínimo 1.")
  .max(LIMITE_PAGINA_MAX, `limite deve ser no máximo ${LIMITE_PAGINA_MAX}.`)
  .default(LIMITE_PAGINA_PADRAO);

type Cursor = { t: Date; id: string };

export function codificarCursor(item: { criadoEm: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ t: item.criadoEm.toISOString(), id: item.id })).toString(
    "base64url",
  );
}

export function decodificarCursor(cursor: string | undefined): Cursor | null {
  if (!cursor) return null;
  try {
    const bruto = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      t?: unknown;
      id?: unknown;
    };
    const t = typeof bruto.t === "string" ? new Date(bruto.t) : null;
    if (!t || Number.isNaN(t.getTime()) || typeof bruto.id !== "string") throw new Error();
    return { t, id: bruto.id };
  } catch {
    throw new ErroApi("parametro_invalido", "Cursor inválido. Use o valor de paginacao.proximo_cursor.", {
      campo: "cursor",
    });
  }
}

/** Filtro keyset para ordem `criadoEm desc, id desc` (página seguinte ao cursor). */
export function filtroCursor(c: Cursor | null) {
  if (!c) return {};
  return {
    OR: [{ criadoEm: { lt: c.t } }, { criadoEm: c.t, id: { lt: c.id } }],
  };
}

/** Recebe `limite + 1` itens e monta a página + metadados. */
export function paginar<T extends { criadoEm: Date; id: string }>(
  itens: T[],
  limite: number,
): { pagina: T[]; paginacao: Paginacao } {
  const temMais = itens.length > limite;
  const pagina = temMais ? itens.slice(0, limite) : itens;
  const ultimo = pagina[pagina.length - 1];
  return {
    pagina,
    paginacao: {
      limite,
      tem_mais: temMais,
      proximo_cursor: temMais && ultimo ? codificarCursor(ultimo) : null,
    },
  };
}

/**
 * Data ISO 8601. Aceita data-hora com fuso (`2026-12-01T10:00:00-03:00`) ou só
 * a data (`2026-12-01`), interpretada no horário de Brasília. Em `ate`, data
 * sem hora inclui o dia inteiro.
 */
export function esquemaData(campo: "desde" | "ate") {
  return z
    .string()
    .trim()
    .transform((valor, ctx) => {
      const soData = /^\d{4}-\d{2}-\d{2}$/.test(valor);
      const comHora = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(valor);
      const data = soData ? new Date(`${valor}T00:00:00-03:00`) : comHora ? new Date(valor) : null;
      if (!data || Number.isNaN(data.getTime())) {
        ctx.addIssue({
          code: "custom",
          message: `${campo} deve ser uma data ISO 8601 (ex.: 2026-12-01 ou 2026-12-01T10:00:00-03:00).`,
        });
        return z.NEVER;
      }
      if (soData && campo === "ate") return new Date(data.getTime() + 24 * 60 * 60 * 1000);
      return data;
    });
}

/* ------------------------------------------------------------------ números */

export const ACOES_NUMERO = ["finish", "cancel", "ban", "resend"] as const;

/** Ids são cuid: recusa lixo antes de ir ao banco. */
const FORMATO_ID = /^[a-z0-9]{10,40}$/i;

/**
 * Busca um número da conta. Id de outra conta responde 404 (nunca 403), para
 * não revelar que existe.
 */
export async function buscarNumeroDaConta(usuarioId: string, id: string): Promise<Pedido> {
  if (!FORMATO_ID.test(id)) throw new ErroApi("nao_encontrado", "Número não encontrado.");
  const pedido = await prisma.pedido.findFirst({
    where: { id, usuarioId, tipo: "NUMERO_VIRTUAL" },
  });
  if (!pedido) throw new ErroApi("nao_encontrado", "Número não encontrado.");
  return pedido;
}

/* ------------------------------------------------------------------ serialização */

export const MOEDA = "BRL" as const;

export const STATUS_NUMERO = [
  "CRIANDO",
  "AGUARDANDO",
  "RECEBIDO",
  "CONCLUIDO",
  "CANCELADO",
  "EXPIRADO",
  "REPORTADO",
  "FALHOU",
] as const;

/** Motivo público do estorno — desacoplado dos códigos internos. */
export const MOTIVOS_ESTORNO = [
  "falha_na_compra",
  "sem_sms",
  "cancelado",
  "expirado",
  "reportado",
  "numero_indisponivel",
  "manual",
  "outro",
] as const;
export type MotivoEstornoPublico = (typeof MOTIVOS_ESTORNO)[number];

function motivoPublico(pedido: Pedido): MotivoEstornoPublico | null {
  if (!pedido.estornadoEm) return null;
  switch (pedido.motivoEstorno) {
    case "fornecedor_falhou":
    case "preso_criando":
      return "falha_na_compra";
    case "sem_sms":
    case "cancelado":
    case "expirado":
    case "reportado":
    case "manual":
      return pedido.motivoEstorno;
    case "nao_encontrado":
      return "numero_indisponivel";
    default:
      return "outro";
  }
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function texto(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function serializarMensagens(bruto: unknown) {
  if (!Array.isArray(bruto)) return [];
  return (bruto as Partial<Mensagem>[]).map((m) => ({
    codigo: texto(m?.code),
    texto: texto(m?.text),
    remetente: texto(m?.sender),
    recebida_em: texto(m?.received_at),
  }));
}

/** Representação pública de um número (pedido). Nunca expõe custo nem ids externos. */
export function serializarNumero(pedido: Pedido) {
  return {
    id: pedido.id,
    produto: pedido.produto,
    produto_nome: nomeServico(pedido.produto),
    servidor: pedido.servidor,
    servidor_nome: pedido.servidor === null ? null : rotuloServidor(pedido.servidor),
    pais: pedido.pais,
    operadora: pedido.operadora,
    ddd: pedido.ddd,
    telefone: pedido.telefone,
    status: pedido.status,
    ativo: pedidoAtivo(pedido.status),
    encerrado: pedidoEncerrado(pedido.status),
    recebeu_sms: pedido.recebeuSms,
    mensagens: serializarMensagens(pedido.mensagens),
    valor_centavos: pedido.vendaCentavos,
    moeda: MOEDA,
    estornado: pedido.estornadoEm !== null,
    estornado_em: iso(pedido.estornadoEm),
    motivo_estorno: motivoPublico(pedido),
    origem: pedido.origem === "api" ? "api" : "web",
    criado_em: pedido.criadoEm.toISOString(),
    expira_em: iso(pedido.expiraEm),
    cancelavel_em: pedido.servidor === null ? null : cancelavelEm(pedido.criadoEm, pedido.servidor).toISOString(),
    cancelamento_automatico_em: iso(pedido.cancelarAutoEm),
    sms_recebido_em: iso(pedido.smsRecebidoEm),
    atualizado_em: pedido.atualizadoEm.toISOString(),
  };
}

export const TIPOS_LANCAMENTO = ["recarga", "compra", "estorno", "ajuste", "bonus"] as const;

export function serializarLancamento(l: Lancamento) {
  return {
    id: l.id,
    tipo: l.tipo.toLowerCase() as (typeof TIPOS_LANCAMENTO)[number],
    valor_centavos: l.centavos,
    saldo_depois_centavos: l.saldoDepoisCentavos,
    moeda: MOEDA,
    descricao: l.descricao,
    numero_id: l.pedidoId,
    criado_em: l.criadoEm.toISOString(),
  };
}
