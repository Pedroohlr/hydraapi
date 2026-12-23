import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { prisma } from "./prisma";
import type { Usuario } from "@prisma/client";

/**
 * Chave de API do cliente. Diferente de senha, chave de API tem entropia alta
 * de propósito (24 bytes aleatórios) — por isso o hash aqui é SHA-256 (rápido,
 * pra consulta não pesar a cada chamada), não bcrypt. bcrypt é pra senha
 * curta e de baixa entropia, onde o custo computacional é a defesa; aqui a
 * defesa já é o tamanho da chave.
 */

const PREFIXO = "hyd_live_";

/** Máximo de chaves ATIVAS (não revogadas) por conta. */
export const MAX_CHAVES_ATIVAS = 10;

/** Tamanho máximo do nome da chave. */
export const MAX_NOME_CHAVE = 60;

/** `ultimoUsoEm` é gravado no máximo uma vez por minuto por chave. */
const INTERVALO_ULTIMO_USO_MS = 60_000;

function hash(chave: string): string {
  return createHash("sha256").update(chave).digest("hex");
}

/** Gera a chave em texto puro — só existe aqui, nunca mais depois disso. */
function gerarChaveBruta(): string {
  return PREFIXO + randomBytes(24).toString("base64url");
}

export class LimiteDeChaves extends Error {
  constructor() {
    super(
      `Você já tem ${MAX_CHAVES_ATIVAS} chaves ativas. Revogue uma que não usa mais para gerar outra.`,
    );
    this.name = "LimiteDeChaves";
  }
}

export type ResultadoCriarChave =
  | { ok: true; id: string; nome: string; prefixo: string; chave: string }
  | { ok: false; erro: string };

/**
 * Cria uma chave respeitando o limite de chaves ativas. O lock por usuário
 * (advisory lock da transação) impede que dois cliques simultâneos passem
 * juntos pela contagem.
 */
export async function criarChaveApiLimitada(
  usuarioId: string,
  nomeBruto: string,
): Promise<ResultadoCriarChave> {
  const nome = nomeBruto.trim().slice(0, MAX_NOME_CHAVE) || "Chave padrão";
  const bruta = gerarChaveBruta();

  try {
    const registro = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"chave-api:" + usuarioId}))`;
      const ativas = await tx.chaveApi.count({ where: { usuarioId, revogadaEm: null } });
      if (ativas >= MAX_CHAVES_ATIVAS) throw new LimiteDeChaves();
      return tx.chaveApi.create({
        data: {
          usuarioId,
          nome,
          chaveHash: hash(bruta),
          prefixo: bruta.slice(0, PREFIXO.length + 6),
        },
      });
    });
    // Única vez que a chave em texto puro existe fora da memória do cliente.
    return { ok: true, id: registro.id, nome: registro.nome, prefixo: registro.prefixo, chave: bruta };
  } catch (erro) {
    if (erro instanceof LimiteDeChaves) return { ok: false, erro: erro.message };
    throw erro;
  }
}

/**
 * Compatibilidade com chamadores antigos: mesma forma de retorno de antes,
 * mas respeitando o limite (lança `LimiteDeChaves`).
 */
export async function criarChaveApi(usuarioId: string, nome: string) {
  const r = await criarChaveApiLimitada(usuarioId, nome);
  if (!r.ok) throw new LimiteDeChaves();
  return r;
}

/** Revoga a chave; devolve `false` se não existia, era de outro ou já estava revogada. */
export async function revogarChaveApi(usuarioId: string, chaveId: string): Promise<boolean> {
  const r = await prisma.chaveApi.updateMany({
    where: { id: chaveId, usuarioId, revogadaEm: null },
    data: { revogadaEm: new Date() },
  });
  return r.count > 0;
}

export async function listarChavesApi(usuarioId: string) {
  return prisma.chaveApi.findMany({
    where: { usuarioId },
    orderBy: [{ revogadaEm: { sort: "desc", nulls: "first" } }, { criadoEm: "desc" }],
    select: {
      id: true,
      nome: true,
      prefixo: true,
      criadoEm: true,
      ultimoUsoEm: true,
      revogadaEm: true,
    },
  });
}

/**
 * Autentica uma chamada da API pública pelo header `X-Api-Key` (aceita também
 * `Authorization: Bearer <chave>`). Atualiza `ultimoUsoEm` best-effort e no
 * máximo uma vez por minuto — sem isso, cada chamada viraria uma escrita.
 */
export async function autenticarApiKey(req: Request): Promise<Usuario | null> {
  const chave = extrairChave(req);
  if (!chave || !chave.startsWith(PREFIXO) || chave.length > 200) return null;

  const registro = await prisma.chaveApi.findUnique({
    where: { chaveHash: hash(chave) },
    include: { usuario: true },
  });
  if (!registro || registro.revogadaEm) return null;

  const agora = Date.now();
  if (!registro.ultimoUsoEm || agora - registro.ultimoUsoEm.getTime() >= INTERVALO_ULTIMO_USO_MS) {
    const limite = new Date(agora - INTERVALO_ULTIMO_USO_MS);
    prisma.chaveApi
      .updateMany({
        where: {
          id: registro.id,
          OR: [{ ultimoUsoEm: null }, { ultimoUsoEm: { lt: limite } }],
        },
        data: { ultimoUsoEm: new Date(agora) },
      })
      .catch(() => undefined);
  }

  return registro.usuario;
}

function extrairChave(req: Request): string | null {
  const direta = req.headers.get("x-api-key")?.trim();
  if (direta) return direta;
  const auth = req.headers.get("authorization")?.trim();
  const m = auth?.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}
