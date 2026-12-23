import "server-only";
import type { Prisma, TipoLancamento } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Toda movimentação de saldo passa por aqui.
 *
 * Duas invariantes que este módulo existe para garantir:
 *  1. `Usuario.saldoCentavos` e a soma de `Lancamento.centavos` nunca
 *     divergem — as duas escritas acontecem na mesma transação.
 *  2. O saldo nunca fica negativo: o débito é condicional e falha se o saldo
 *     tiver mudado desde a leitura (duas compras simultâneas, por exemplo).
 */

export type Movimento = {
  usuarioId: string;
  tipo: TipoLancamento;
  /** Sempre positivo: o sentido vem da função usada. */
  centavos: number;
  descricao: string;
  pedidoId?: string;
  pagamentoId?: string;
  /** Admin responsável, nos lançamentos de AJUSTE. */
  autorId?: string;
};

export class SaldoInsuficiente extends Error {
  constructor(
    readonly necessarioCentavos: number,
    readonly disponivelCentavos: number,
  ) {
    super("Saldo insuficiente");
    this.name = "SaldoInsuficiente";
  }
}

function validarValor(centavos: number) {
  if (!Number.isInteger(centavos)) {
    throw new Error(`Valor em centavos precisa ser inteiro: ${centavos}`);
  }
  if (centavos <= 0) {
    throw new Error(`Valor precisa ser positivo: ${centavos}`);
  }
}

/**
 * Credita a carteira. Usado por recarga paga, estorno e ajuste do admin.
 * Pode ser chamado dentro de uma transação externa (`tx`).
 */
export async function creditar(mov: Movimento, tx?: Prisma.TransactionClient) {
  validarValor(mov.centavos);
  const executar = async (db: Prisma.TransactionClient) => {
    const usuario = await db.usuario.update({
      where: { id: mov.usuarioId },
      data: { saldoCentavos: { increment: mov.centavos } },
      select: { saldoCentavos: true },
    });

    return db.lancamento.create({
      data: {
        usuarioId: mov.usuarioId,
        tipo: mov.tipo,
        centavos: mov.centavos,
        saldoDepoisCentavos: usuario.saldoCentavos,
        descricao: mov.descricao,
        pedidoId: mov.pedidoId,
        pagamentoId: mov.pagamentoId,
        autorId: mov.autorId,
      },
    });
  };

  if (tx) return executar(tx);
  return prisma.$transaction(executar);
}

/**
 * Debita a carteira, falhando se não houver saldo.
 *
 * O `updateMany` com `saldoCentavos: { gte: ... }` é o ponto central: o banco
 * decide se há saldo, não a aplicação. Duas compras disparadas ao mesmo tempo
 * com saldo para apenas uma resultam em uma aprovada e uma recusada, em vez
 * de saldo negativo.
 */
export async function debitar(mov: Movimento, tx?: Prisma.TransactionClient) {
  validarValor(mov.centavos);
  const executar = async (db: Prisma.TransactionClient) => {
    const afetados = await db.usuario.updateMany({
      where: { id: mov.usuarioId, saldoCentavos: { gte: mov.centavos } },
      data: { saldoCentavos: { decrement: mov.centavos } },
    });

    if (afetados.count === 0) {
      const atual = await db.usuario.findUnique({
        where: { id: mov.usuarioId },
        select: { saldoCentavos: true },
      });
      throw new SaldoInsuficiente(mov.centavos, atual?.saldoCentavos ?? 0);
    }

    const usuario = await db.usuario.findUniqueOrThrow({
      where: { id: mov.usuarioId },
      select: { saldoCentavos: true },
    });

    return db.lancamento.create({
      data: {
        usuarioId: mov.usuarioId,
        tipo: mov.tipo,
        centavos: -mov.centavos,
        saldoDepoisCentavos: usuario.saldoCentavos,
        descricao: mov.descricao,
        pedidoId: mov.pedidoId,
        pagamentoId: mov.pagamentoId,
        autorId: mov.autorId,
      },
    });
  };

  if (tx) return executar(tx);
  return prisma.$transaction(executar);
}

/**
 * Confere se o saldo materializado bate com o livro-caixa. Usado na tela de
 * auditoria do admin — divergência aqui significa bug, não dado ruim.
 */
export async function conferirSaldo(usuarioId: string) {
  const [usuario, soma] = await Promise.all([
    prisma.usuario.findUniqueOrThrow({
      where: { id: usuarioId },
      select: { saldoCentavos: true },
    }),
    prisma.lancamento.aggregate({
      where: { usuarioId },
      _sum: { centavos: true },
    }),
  ]);

  const ledger = soma._sum.centavos ?? 0;
  return {
    saldoCentavos: usuario.saldoCentavos,
    ledgerCentavos: ledger,
    confere: usuario.saldoCentavos === ledger,
    diferencaCentavos: usuario.saldoCentavos - ledger,
  };
}

/**
 * Conferência global: soma dos saldos materializados contra a soma do
 * livro-caixa. Tem que ser 0 — qualquer outro valor é bug. Rodada pelo cron.
 */
export async function conferirLedgerGlobal() {
  const [saldos, ledger] = await Promise.all([
    prisma.usuario.aggregate({ _sum: { saldoCentavos: true } }),
    prisma.lancamento.aggregate({ _sum: { centavos: true } }),
  ]);
  const saldoTotal = saldos._sum.saldoCentavos ?? 0;
  const ledgerTotal = ledger._sum.centavos ?? 0;
  return { saldoTotal, ledgerTotal, diferenca: saldoTotal - ledgerTotal };
}

/** Usuários cujo saldo diverge do ledger (para investigar quando o global ≠ 0). */
export async function usuariosDivergentes(limite = 20) {
  return prisma.$queryRaw<{ id: string; email: string; saldo: number; ledger: number }[]>`
    SELECT u."id", u."email", u."saldoCentavos" AS saldo, COALESCE(SUM(l."centavos"), 0)::int AS ledger
    FROM "Usuario" u
    LEFT JOIN "Lancamento" l ON l."usuarioId" = u."id"
    GROUP BY u."id"
    HAVING u."saldoCentavos" <> COALESCE(SUM(l."centavos"), 0)
    LIMIT ${limite}
  `;
}
