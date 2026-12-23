import "server-only";
import { prisma } from "./prisma";

/**
 * Ticket de suporte. Fechar é só um sinal de "resolvido" — não trava a
 * conversa: se o cliente escreve de novo num ticket FECHADO, ele reabre
 * sozinho (é estranho pro cliente mandar mensagem e o ticket continuar
 * "fechado" na cara dele).
 */

export async function criarTicket(usuarioId: string, assunto: string, mensagem: string) {
  return prisma.ticket.create({
    data: {
      usuarioId,
      assunto: assunto.trim(),
      mensagens: { create: { texto: mensagem.trim(), deAdmin: false } },
    },
  });
}

export async function responderTicket(ticketId: string, texto: string, deAdmin: boolean) {
  await prisma.mensagemTicket.create({
    data: { ticketId, texto: texto.trim(), deAdmin },
  });

  // Cliente respondendo reabre; admin respondendo só sobe na lista (toca
  // atualizadoEm à mão, pra não depender de update "vazio" bater o
  // @updatedAt), sem mexer no status — quem decide "resolvido" é o cliente.
  await prisma.ticket.update({
    where: { id: ticketId },
    data: deAdmin
      ? { atualizadoEm: new Date() }
      : { status: "ABERTO", fechadoEm: null },
  });
}

export async function fecharTicket(ticketId: string) {
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { status: "FECHADO", fechadoEm: new Date() },
  });
}

export async function reabrirTicket(ticketId: string) {
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { status: "ABERTO", fechadoEm: null },
  });
}

export function listarTicketsUsuario(usuarioId: string) {
  return prisma.ticket.findMany({
    where: { usuarioId },
    orderBy: { atualizadoEm: "desc" },
  });
}

export function listarTicketsAdmin(status?: "ABERTO" | "FECHADO") {
  return prisma.ticket.findMany({
    where: status ? { status } : {},
    orderBy: { atualizadoEm: "desc" },
    include: { usuario: { select: { nome: true, email: true } } },
  });
}

export function obterTicket(ticketId: string) {
  return prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      mensagens: { orderBy: { criadoEm: "asc" } },
      usuario: { select: { id: true, nome: true, email: true } },
    },
  });
}
