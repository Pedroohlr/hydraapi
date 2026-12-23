import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

type Cliente = Prisma.TransactionClient | typeof prisma;

/**
 * Registra uma ação administrativa (papel, bloqueio, preço, config, ajuste
 * de saldo, estorno manual). Fora de transação nunca lança: auditoria não
 * derruba a ação. Dentro de uma `tx`, deixa o erro subir para a transação
 * inteira voltar — ação financeira sem trilha não deve existir.
 */
export async function registrarAuditoria(
  dados: {
    autorId: string;
    acao: string;
    alvoTipo: string;
    alvoId?: string | null;
    detalhes?: Prisma.InputJsonValue;
  },
  tx?: Prisma.TransactionClient,
) {
  const cliente: Cliente = tx ?? prisma;
  const registro = cliente.auditoriaAdmin.create({
    data: {
      autorId: dados.autorId,
      acao: dados.acao,
      alvoTipo: dados.alvoTipo,
      alvoId: dados.alvoId ?? null,
      detalhes: dados.detalhes ?? {},
    },
  });
  if (tx) {
    await registro;
    return;
  }
  try {
    await registro;
  } catch (erro) {
    console.error("[auditoria] falha ao registrar", dados.acao, erro);
  }
}
