import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { getSessao } from "./auth";
import { emailConfigurado } from "./email";
import type { Usuario } from "@prisma/client";

/**
 * Carrega o usuário da sessão direto do banco. Sempre do banco, nunca só do
 * JWT: papel, saldo e bloqueio mudam sem o cookie ser reemitido. Token com
 * `ver` diferente de `sessaoVersao` foi revogado (troca de senha, "sair de
 * todos", bloqueio, troca de papel) e é tratado como sem sessão.
 *
 * `cache` deduplica dentro da mesma requisição (layout + página + actions).
 */
export const usuarioAtual = cache(async (): Promise<Usuario | null> => {
  const sessao = await getSessao();
  if (!sessao) return null;
  const usuario = await prisma.usuario.findUnique({ where: { id: sessao.sub } });
  if (!usuario) return null;
  if (usuario.sessaoVersao !== sessao.ver) return null;
  return usuario;
});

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
 * Para Route Handlers: sem redirect (que viraria um 307 para HTML numa
 * chamada fetch). Devolve null e quem chama responde 401.
 */
export async function exigirUsuarioApi(): Promise<Usuario | null> {
  return usuarioAtual();
}

/**
 * Conta bloqueada continua entrando e vendo o histórico, mas não compra nem
 * recarrega — por isso a checagem é separada do login.
 */
export function contaBloqueada(usuario: Usuario): string | null {
  if (!usuario.bloqueadoEm) return null;
  return usuario.motivoBloqueio || "Sua conta está suspensa. Fale com o suporte.";
}

/** Motivo para NÃO deixar comprar, ou null se pode. */
export function pendenciaParaComprar(usuario: Usuario): string | null {
  return contaBloqueada(usuario);
}

/**
 * Motivo para NÃO deixar recarregar, ou null se pode. E-mail confirmado é
 * exigido antes de pôr dinheiro (antifraude) — mas só quando há SMTP, senão o
 * cliente ficaria preso sem ter como confirmar.
 */
export function pendenciaParaRecarga(usuario: Usuario): string | null {
  const bloqueio = contaBloqueada(usuario);
  if (bloqueio) return bloqueio;
  if (!usuario.emailVerificadoEm && emailConfigurado()) {
    return "Confirme seu e-mail antes de fazer a primeira recarga. Reenvie o link em Minha conta.";
  }
  return null;
}
