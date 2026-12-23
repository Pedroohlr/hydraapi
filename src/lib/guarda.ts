import "server-only";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { getSessao } from "./auth";
import type { Usuario } from "@prisma/client";

/**
 * Carrega o usuário da sessão direto do banco. Sempre do banco, nunca só do
 * JWT: papel, saldo e bloqueio mudam sem o cookie ser reemitido.
 */
export async function usuarioAtual(): Promise<Usuario | null> {
  const sessao = await getSessao();
  if (!sessao) return null;
  return prisma.usuario.findUnique({ where: { id: sessao.sub } });
}

/** Exige sessão de cliente (ou admin, que também usa a área do cliente). */
export async function exigirUsuario(): Promise<Usuario> {
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/entrar");
  return usuario;
}

/** Exige papel ADMIN; cliente que tentar entrar volta pra própria área. */
export async function exigirAdmin(): Promise<Usuario> {
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/entrar");
  if (usuario.papel !== "ADMIN") redirect("/app");
  return usuario;
}

/**
 * Conta bloqueada continua entrando e vendo o histórico, mas não compra nem
 * recarrega — por isso a checagem é separada do login.
 */
export function contaBloqueada(usuario: Usuario): string | null {
  if (!usuario.bloqueadoEm) return null;
  return usuario.motivoBloqueio || "Sua conta está suspensa. Fale com o suporte.";
}
