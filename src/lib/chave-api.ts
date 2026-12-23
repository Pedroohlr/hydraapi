import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { prisma } from "./prisma";
import type { Usuario } from "@prisma/client";

/**
 * Chave de API do cliente. Diferente de senha, chave de API tem entropia alta
 * de propósito (32 bytes aleatórios) — por isso o hash aqui é SHA-256 (rápido,
 * pra consulta não pesar a cada chamada), não bcrypt. bcrypt é pra senha
 * curta e de baixa entropia, onde o custo computacional é a defesa; aqui a
 * defesa já é o tamanho da chave.
 */

const PREFIXO = "hyd_live_";

function hash(chave: string): string {
  return createHash("sha256").update(chave).digest("hex");
}

/** Gera a chave em texto puro — só existe aqui, nunca mais depois disso. */
function gerarChaveBruta(): string {
  return PREFIXO + randomBytes(24).toString("base64url");
}

export async function criarChaveApi(usuarioId: string, nome: string) {
  const bruta = gerarChaveBruta();
  const registro = await prisma.chaveApi.create({
    data: {
      usuarioId,
      nome: nome.trim() || "Chave padrão",
      chaveHash: hash(bruta),
      prefixo: bruta.slice(0, PREFIXO.length + 6),
    },
  });
  // Única vez que a chave em texto puro existe fora da memória do cliente.
  return { ...registro, chave: bruta };
}

export async function revogarChaveApi(usuarioId: string, chaveId: string) {
  await prisma.chaveApi.updateMany({
    where: { id: chaveId, usuarioId, revogadaEm: null },
    data: { revogadaEm: new Date() },
  });
}

export async function listarChavesApi(usuarioId: string) {
  return prisma.chaveApi.findMany({
    where: { usuarioId },
    orderBy: { criadoEm: "desc" },
  });
}

/**
 * Autentica uma chamada da API pública pelo header `X-Api-Key`. Atualiza
 * `ultimoUsoEm` best-effort (não bloqueia a resposta por causa disso).
 */
export async function autenticarApiKey(req: Request): Promise<Usuario | null> {
  const chave = req.headers.get("x-api-key")?.trim();
  if (!chave) return null;

  const registro = await prisma.chaveApi.findUnique({
    where: { chaveHash: hash(chave) },
    include: { usuario: true },
  });
  if (!registro || registro.revogadaEm) return null;

  prisma.chaveApi
    .update({ where: { id: registro.id }, data: { ultimoUsoEm: new Date() } })
    .catch(() => {});

  return registro.usuario;
}
