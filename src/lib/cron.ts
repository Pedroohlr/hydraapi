import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { Pedido } from "@prisma/client";
import { prisma } from "./prisma";
import { LIMITE_CRIANDO_MS, cancelarAutomaticos, reconciliarCriando, sincronizar } from "./pedidos";
import { listarPedidos as listarNoProvedor, obterSaldo, type Pedido as PedidoProvedor } from "./meusms";
import { conferirLedgerGlobal, usuariosDivergentes } from "./carteira";
import { gravarConfig, lerConfig } from "./precos";
import { formatarCentavos } from "./formato";
import { alertar } from "./alertas";
import { log } from "./log";
import { executarRotinasEmail } from "./email/rotinas";
import { completarTaxasPendentes } from "./stripe";
import { processarEntregasPendentes } from "./webhooks";
import { avancarPedidosTeste } from "./sandbox";
import { registrarVerificacoesStatus } from "./status";

/** Chaves de Config usadas pelo cron (lidas pelo admin e pelo /api/health). */
export const CHAVES_CRON = {
  ultimaExecucao: "cron_ultima_execucao",
  ultimoResultado: "cron_ultimo_resultado",
  ultimaSaude: "cron_ultima_verificacao_saude",
  saldoFornecedor: "fornecedor_saldo_centavos",
  saldoFornecedorEm: "fornecedor_saldo_em",
} as const;

/** Intervalo entre verificações pesadas (saldo do fornecedor, ledger global). */
const INTERVALO_SAUDE_MS = 10 * 60 * 1000;
/** Piso absoluto de saldo no fornecedor que dispara alerta. */
const PISO_SALDO_FORNECEDOR_CENTAVOS = Number(process.env.ALERTA_SALDO_FORNECEDOR_MIN_CENTAVOS ?? 20000);

/** Comparação em tempo constante (hash antes, para tamanhos diferentes). */
export function segredoConfere(enviado: string | null | undefined, esperado: string | undefined) {
  if (!enviado || !esperado) return false;
  const a = createHash("sha256").update(enviado).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

async function emLotes<T>(itens: T[], tamanho: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) {
    await Promise.all(itens.slice(i, i + tamanho).map(fn));
  }
}

export type ResultadoCron = {
  ok: boolean;
  duracaoMs: number;
  ativosVerificados: number;
  estornados: number;
  criandoVerificados: number;
  criandoResolvidos: number;
  falhas: number;
  webhooks?: { tentadas: number; entregues: number };
  cancelamentoAutomatico?: { verificados: number; cancelados: number };
  status?: Record<string, unknown>;
  saude?: Record<string, unknown>;
};

/**
 * Rede de segurança do dinheiro. Roda a cada 1 minuto:
 *  1. sincroniza números ativos (estorna os que acabaram sem SMS — o polling
 *     da tela só roda com o cliente olhando);
 *  2. reconcilia pedidos presos em CRIANDO (falha ambígua na compra);
 *  3. a cada 10 min: saldo no fornecedor × passivo e ledger global;
 *  4. limpa tabelas temporárias.
 */
export async function executarCron(): Promise<ResultadoCron> {
  const inicio = Date.now();
  let falhas = 0;
  let estornados = 0;

  // 1. Ativos — os mais antigos sem sincronizar primeiro.
  const ativos = await prisma.pedido.findMany({
    where: {
      tipo: "NUMERO_VIRTUAL",
      status: { in: ["AGUARDANDO", "RECEBIDO"] },
      meusmsId: { not: null },
    },
    orderBy: [{ sincronizadoEm: { sort: "asc", nulls: "first" } }],
    take: 150,
  });

  await emLotes(ativos, 5, async (pedido) => {
    try {
      const depois = await sincronizar(pedido, { maxIdadeMs: 20_000 });
      if (!pedido.estornadoEm && depois.estornadoEm) estornados++;
    } catch (erro) {
      falhas++;
      log.error("cron.sincronizar_falhou", { pedidoId: pedido.id, erro });
    }
  });

  // 1b. Cancelamento automático escolhido pelo cliente em Minha conta.
  const cancelamentoAutomatico = await cancelarAutomaticos().catch((erro) => {
    log.error("cron.cancelamento_automatico_falhou", { erro });
    return null;
  });
  if (cancelamentoAutomatico) estornados += cancelamentoAutomatico.cancelados;

  // 2. CRIANDO há mais de 30s: busca a lista do fornecedor UMA vez.
  const criando = await prisma.pedido.findMany({
    where: {
      tipo: "NUMERO_VIRTUAL",
      status: "CRIANDO",
      estornadoEm: null,
      criadoEm: { lt: new Date(Date.now() - 30_000) },
    },
    orderBy: { criadoEm: "asc" },
    take: 50,
  });

  let criandoResolvidos = 0;
  if (criando.length > 0) {
    let lista: PedidoProvedor[] | undefined;
    try {
      lista = await listarNoProvedor(100);
    } catch (erro) {
      log.warn("cron.listar_fornecedor_falhou", { erro });
    }
    for (const pedido of criando) {
      try {
        const depois: Pedido = lista
          ? await reconciliarCriando(pedido, lista)
          : await reconciliarCriando(pedido);
        if (depois.status !== "CRIANDO" || depois.estornadoEm) criandoResolvidos++;
        if (!pedido.estornadoEm && depois.estornadoEm) estornados++;
      } catch (erro) {
        falhas++;
        log.error("cron.reconciliar_falhou", { pedidoId: pedido.id, erro });
      }
    }
    const muitoVelhos = criando.filter(
      (p) => Date.now() - p.criadoEm.getTime() > LIMITE_CRIANDO_MS * 2,
    ).length;
    if (muitoVelhos > 0) {
      void alertar("aviso", "Pedidos presos em CRIANDO há mais de 10 minutos", {
        quantidade: muitoVelhos,
      });
    }
  }

  if (ativos.length > 0 && falhas >= Math.max(3, Math.ceil(ativos.length / 2))) {
    void alertar("critico", "Cron: maioria das sincronizações falhando (fornecedor fora?)", {
      falhas,
      verificados: ativos.length,
    }, { chave: "cron:falhas" });
  }

  // 2b. Webhooks dos clientes que falharam e venceram o backoff.
  const webhooks = await processarEntregasPendentes().catch((erro) => {
    log.error("cron.webhooks_falhou", { erro });
    return null;
  });

  // 2b'. Pedidos do sandbox evoluem sozinhos (para os webhooks de teste).
  await avancarPedidosTeste().catch((erro) => log.error("cron.sandbox_falhou", { erro }));

  // 2c. Amostras da página de status (a função decide a frequência).
  const status = await registrarVerificacoesStatus().catch((erro) => {
    log.error("cron.status_falhou", { erro });
    return null;
  });

  // 3. Saúde (a cada 10 min).
  let saude: Record<string, unknown> | undefined;
  const ultimaSaude = Date.parse(await lerConfig(CHAVES_CRON.ultimaSaude));
  if (!Number.isFinite(ultimaSaude) || Date.now() - ultimaSaude > INTERVALO_SAUDE_MS) {
    await gravarConfig(CHAVES_CRON.ultimaSaude, new Date().toISOString());
    saude = await verificarSaude();
    // E-mails agendados (lembrete de confirmação, saldo parado, resumo diário).
    saude.emails = await executarRotinasEmail();
    // Taxas da Stripe que ainda estavam "pending" quando o webhook chegou.
    saude.taxasStripeCompletadas = await completarTaxasPendentes().catch(() => 0);
  }

  // 4. Limpeza.
  await Promise.allSettled([
    prisma.idempotenciaApi.deleteMany({
      where: { criadoEm: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    }),
    prisma.limiteTaxa.deleteMany({ where: { expiraEm: { lt: new Date() } } }),
    prisma.tokenUsuario.deleteMany({
      where: { expiraEm: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
  ]);

  const resultado: ResultadoCron = {
    ok: falhas === 0,
    duracaoMs: Date.now() - inicio,
    ativosVerificados: ativos.length,
    estornados,
    criandoVerificados: criando.length,
    criandoResolvidos,
    falhas,
    ...(webhooks && webhooks.tentadas > 0 ? { webhooks } : {}),
    ...(cancelamentoAutomatico && cancelamentoAutomatico.verificados > 0 ? { cancelamentoAutomatico } : {}),
    ...(status ? { status } : {}),
    ...(saude ? { saude } : {}),
  };

  await gravarConfig(CHAVES_CRON.ultimaExecucao, new Date().toISOString());
  await gravarConfig(CHAVES_CRON.ultimoResultado, JSON.stringify(resultado));
  log.info("cron.concluido", resultado);
  return resultado;
}

/** Saldo no fornecedor × passivo dos clientes, e ledger global. */
async function verificarSaude(): Promise<Record<string, unknown>> {
  const saude: Record<string, unknown> = {};

  const ledger = await conferirLedgerGlobal();
  saude.ledgerDiferenca = ledger.diferenca;
  if (ledger.diferenca !== 0) {
    const divergentes = await usuariosDivergentes(5);
    void alertar("critico", "Divergência no ledger (bug!)", {
      diferenca: formatarCentavos(ledger.diferenca),
      usuarios: divergentes.map((d) => `${d.email}: saldo ${d.saldo} × ledger ${d.ledger}`),
    }, { chave: "ledger" });
  }

  const passivo = await prisma.usuario.aggregate({
    where: { papel: "CLIENTE" },
    _sum: { saldoCentavos: true },
  });
  const passivoCentavos = passivo._sum.saldoCentavos ?? 0;
  saude.passivoCentavos = passivoCentavos;

  try {
    const saldo = await obterSaldo();
    const saldoCentavos = Math.round(Number.parseFloat(saldo.balance) * 100);
    if (Number.isFinite(saldoCentavos)) {
      saude.saldoFornecedorCentavos = saldoCentavos;
      await gravarConfig(CHAVES_CRON.saldoFornecedor, String(saldoCentavos));
      await gravarConfig(CHAVES_CRON.saldoFornecedorEm, new Date().toISOString());
      if (saldoCentavos < PISO_SALDO_FORNECEDOR_CENTAVOS) {
        void alertar("critico", "Saldo baixo no fornecedor — recarregue", {
          saldo: formatarCentavos(saldoCentavos),
          piso: formatarCentavos(PISO_SALDO_FORNECEDOR_CENTAVOS),
        }, { chave: "fornecedor:saldo_baixo" });
      } else if (saldoCentavos < passivoCentavos) {
        void alertar("aviso", "Saldo no fornecedor menor que o crédito dos clientes", {
          saldoFornecedor: formatarCentavos(saldoCentavos),
          passivoClientes: formatarCentavos(passivoCentavos),
        }, { chave: "fornecedor:cobertura" });
      }
    }
  } catch (erro) {
    saude.saldoFornecedorErro = true;
    log.warn("cron.saldo_fornecedor_falhou", { erro });
    void alertar("critico", "Fornecedor inacessível (consulta de saldo falhou)", undefined, {
      chave: "fornecedor:fora",
    });
  }

  // Pagamentos pendentes antigos: possível webhook quebrado.
  const pendentesAntigos = await prisma.pagamento.count({
    where: {
      status: "PENDENTE",
      criadoEm: { lt: new Date(Date.now() - 60 * 60 * 1000), gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });
  saude.pagamentosPendentesAntigos = pendentesAntigos;

  return saude;
}
