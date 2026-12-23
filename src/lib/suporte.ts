import "server-only";
import { prisma } from "./prisma";
import { enviarAvisoTicketAdmin, enviarTicketAberto } from "./email";

/**
 * Ticket de suporte. Fechar é só um sinal de "resolvido" — não trava a
 * conversa: se o cliente escreve de novo num ticket FECHADO, ele reabre
 * sozinho (é estranho pro cliente mandar mensagem e o ticket continuar
 * "fechado" na cara dele).
 */

export async function criarTicket(usuarioId: string, assunto: string, mensagem: string) {
  const ticket = await prisma.ticket.create({
    data: {
      usuarioId,
      assunto: assunto.trim(),
      mensagens: { create: { texto: mensagem.trim(), deAdmin: false } },
    },
    include: { usuario: { select: { email: true } } },
  });
  // Confirmação ao cliente e aviso à equipe; nunca derrubam a criação.
  void enviarTicketAberto({ usuarioId, ticketId: ticket.id, assunto: ticket.assunto });
  void enviarAvisoTicketAdmin({ ticketId: ticket.id, assunto: ticket.assunto, clienteEmail: ticket.usuario.email });
  return ticket;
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

  if (!deAdmin) {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { assunto: true, usuario: { select: { email: true } } },
    });
    if (ticket) {
      void enviarAvisoTicketAdmin({ ticketId, assunto: ticket.assunto, clienteEmail: ticket.usuario.email });
    }
  }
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

/** Tickets do cliente com a última mensagem (para saber se o suporte já respondeu). */
export function listarTicketsUsuario(usuarioId: string) {
  return prisma.ticket.findMany({
    where: { usuarioId },
    orderBy: { atualizadoEm: "desc" },
    take: 100,
    include: {
      mensagens: {
        orderBy: { criadoEm: "desc" },
        take: 1,
        select: { deAdmin: true, criadoEm: true },
      },
    },
  });
}

/**
 * Situação do ticket como o cliente entende. ABERTO com a última mensagem do
 * suporte = "Respondido" (a bola está com o cliente).
 */
export function situacaoTicket(status: string, ultimaDoSuporte: boolean) {
  if (status === "FECHADO") {
    return { rotulo: "Resolvido", cor: "default" as const };
  }
  return ultimaDoSuporte
    ? { rotulo: "Respondido", cor: "success" as const }
    : { rotulo: "Aguardando suporte", cor: "warning" as const };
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
