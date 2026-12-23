import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { TipoToken } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Tokens de uso único enviados por e-mail (verificação e recuperação de
 * senha). O valor em texto só existe no link; no banco fica o sha256 —
 * vazamento do banco não dá acesso a contas.
 */

export const VALIDADE_TOKEN_MS: Record<TipoToken, number> = {
  VERIFICAR_EMAIL: 48 * 60 * 60 * 1000,
  RECUPERAR_SENHA: 60 * 60 * 1000,
  TROCAR_EMAIL: 24 * 60 * 60 * 1000,
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function formatoValido(token: string) {
  return /^[A-Za-z0-9_-]{40,64}$/.test(token);
}

/** Gera um token novo e invalida os anteriores do mesmo tipo. Devolve o texto puro. */
export async function emitirToken(usuarioId: string, tipo: TipoToken, dados?: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.tokenUsuario.deleteMany({ where: { usuarioId, tipo, usadoEm: null } }),
    prisma.tokenUsuario.create({
      data: {
        usuarioId,
        tipo,
        tokenHash: hashToken(token),
        dados: dados ?? null,
        expiraEm: new Date(Date.now() + VALIDADE_TOKEN_MS[tipo]),
      },
    }),
  ]);
  return token;
}

/** Confere sem consumir (para decidir se mostra o formulário). */
export async function tokenValido(tipo: TipoToken, token: string | undefined | null) {
  if (!token || !formatoValido(token)) return null;
  const registro = await prisma.tokenUsuario.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!registro || registro.tipo !== tipo || registro.usadoEm || registro.expiraEm < new Date()) {
    return null;
  }
  return { usuarioId: registro.usuarioId };
}

/**
 * Consome o token de forma atômica: dois cliques simultâneos no mesmo link
 * só têm um vencedor (o `updateMany` com `usadoEm: null` decide).
 */
export async function consumirToken(
  tipo: TipoToken,
  token: string | undefined | null,
): Promise<{ usuarioId: string; dados: string | null } | null> {
  if (!token || !formatoValido(token)) return null;
  const agora = new Date();
  const registro = await prisma.tokenUsuario.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!registro || registro.tipo !== tipo || registro.usadoEm || registro.expiraEm < agora) {
    return null;
  }
  const { count } = await prisma.tokenUsuario.updateMany({
    where: { id: registro.id, usadoEm: null },
    data: { usadoEm: agora },
  });
  if (count !== 1) return null;
  return { usuarioId: registro.usuarioId, dados: registro.dados };
}

/** Invalida tudo que estiver pendente (troca de senha, exclusão de conta). */
export async function invalidarTokens(usuarioId: string, tipo?: TipoToken) {
  await prisma.tokenUsuario.deleteMany({
    where: { usuarioId, usadoEm: null, ...(tipo ? { tipo } : {}) },
  });
}
