import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ErroApi } from "./erros-api";

/**
 * Idempotência da API pública (header `Idempotency-Key`), no modelo da Stripe:
 *
 * 1. A chave é GRAVADA antes de processar (unique `usuarioId + chave`). Se o
 *    insert conflita, é repetição: com `statusHttp` preenchido devolvemos a
 *    resposta salva; com `statusHttp` nulo a primeira ainda está rodando (409).
 * 2. Mesma chave com corpo ou rota diferente → 422 (`idempotencia_conflito`).
 * 3. A resposta fica guardada por 24 h.
 *
 * Só guardamos o resultado quando ele é definitivo (2xx) ou incerto (5xx
 * inesperado — o cliente deve conferir em GET /numeros antes de repetir com
 * outra chave). Erros em que nada foi cobrado (saldo, estoque, preço,
 * instabilidade com valor devolvido...) LIBERAM a chave, para que a mesma
 * tentativa possa ser repetida quando a condição mudar.
 */

export const VALIDADE_IDEMPOTENCIA_MS = 24 * 60 * 60 * 1000;

const FORMATO_CHAVE = /^[\x21-\x7E]{1,255}$/;

export type EstadoIdempotencia =
  | { tipo: "novo"; id: string }
  | { tipo: "repetida"; statusHttp: number; resposta: unknown };

/** Hash estável do corpo validado (ordem das chaves não importa). */
export function hashDoCorpo(dados: unknown): string {
  return createHash("sha256").update(serializarOrdenado(dados)).digest("hex");
}

function serializarOrdenado(valor: unknown): string {
  if (valor === null || typeof valor !== "object") return JSON.stringify(valor ?? null);
  if (Array.isArray(valor)) return `[${valor.map(serializarOrdenado).join(",")}]`;
  const obj = valor as Record<string, unknown>;
  const chaves = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${chaves.map((k) => `${JSON.stringify(k)}:${serializarOrdenado(obj[k])}`).join(",")}}`;
}

/** Lê e valida o header. `null` = requisição sem idempotência. */
export function lerChaveIdempotencia(req: Request): string | null {
  const bruta = req.headers.get("idempotency-key");
  if (bruta === null) return null;
  const chave = bruta.trim();
  if (!FORMATO_CHAVE.test(chave)) {
    throw new ErroApi("chave_idempotencia_invalida", undefined, { campo: "Idempotency-Key" });
  }
  return chave;
}

function ehConflitoUnico(erro: unknown): boolean {
  return erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002";
}

/**
 * Reserva a chave. Devolve `novo` (pode processar) ou `repetida` (devolva a
 * resposta salva). Lança `ErroApi` para em andamento (409) e conflito (422).
 */
export async function iniciarIdempotencia(
  usuarioId: string,
  chave: string,
  rota: string,
  hashCorpo: string,
): Promise<EstadoIdempotencia> {
  limparExpiradasDeVezEmQuando();

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const criado = await prisma.idempotenciaApi.create({
        data: { usuarioId, chave, rota, hashCorpo },
        select: { id: true },
      });
      return { tipo: "novo", id: criado.id };
    } catch (erro) {
      if (!ehConflitoUnico(erro)) throw erro;
    }

    const existente = await prisma.idempotenciaApi.findUnique({
      where: { usuarioId_chave: { usuarioId, chave } },
    });
    // Sumiu entre o insert e a leitura (foi liberada): tenta reservar de novo.
    if (!existente) continue;

    // Vencida: apaga e reserva de novo. O `criadoEm` no where evita apagar
    // uma reserva nova que outra requisição acabou de fazer.
    if (Date.now() - existente.criadoEm.getTime() > VALIDADE_IDEMPOTENCIA_MS) {
      await prisma.idempotenciaApi.deleteMany({
        where: { id: existente.id, criadoEm: existente.criadoEm },
      });
      continue;
    }

    if (existente.rota !== rota || existente.hashCorpo !== hashCorpo) {
      throw new ErroApi("idempotencia_conflito", undefined, { campo: "Idempotency-Key" });
    }
    if (existente.statusHttp === null) {
      throw new ErroApi("requisicao_em_andamento", undefined, {
        cabecalhos: { "Retry-After": "2" },
      });
    }
    return { tipo: "repetida", statusHttp: existente.statusHttp, resposta: existente.resposta };
  }

  // Duas corridas seguidas perdidas: trata como em andamento.
  throw new ErroApi("requisicao_em_andamento", undefined, { cabecalhos: { "Retry-After": "2" } });
}

/** Grava a resposta final para repetições futuras. */
export async function concluirIdempotencia(id: string, statusHttp: number, resposta: unknown) {
  await prisma.idempotenciaApi.update({
    where: { id },
    data: { statusHttp, resposta: (resposta ?? Prisma.JsonNull) as Prisma.InputJsonValue },
  });
}

/** Libera a chave (nada foi cobrado): a mesma chave pode ser usada de novo. */
export async function liberarIdempotencia(id: string) {
  await prisma.idempotenciaApi.deleteMany({ where: { id, statusHttp: null } });
}

/** Decide, pelo status, se a resposta é guardada ou se a chave é liberada. */
export function deveGuardarResposta(statusHttp: number): boolean {
  return (statusHttp >= 200 && statusHttp < 300) || statusHttp === 500;
}

function limparExpiradasDeVezEmQuando() {
  if (Math.random() >= 0.01) return;
  void prisma.idempotenciaApi
    .deleteMany({ where: { criadoEm: { lt: new Date(Date.now() - VALIDADE_IDEMPOTENCIA_MS) } } })
    .catch(() => undefined);
}
