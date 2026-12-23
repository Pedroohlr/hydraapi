import "server-only";
import Stripe from "stripe";
import { prisma } from "./prisma";
import { creditar, debitar, SaldoInsuficiente } from "./carteira";
import { CHAVES_CONFIG, lerConfigNumero } from "./precos";
import { inicioDoDia } from "./datas";
import { formatarCentavos } from "./formato";
import { alertar } from "./alertas";
import { log } from "./log";
import { emitirEvento } from "./webhooks";
import {
  enviarCheckoutAbandonado,
  enviarContaSuspensa,
  enviarDisputaAdmin,
  enviarPagamentoFalhou,
  enviarReciboRecarga,
  enviarReembolso,
} from "./email";

/**
 * Recarga de carteira via Stripe Checkout hospedado.
 *
 * Moeda: cobramos sempre em BRL, que é a nossa moeda de recebimento. Quem
 * mostra o preço na moeda local do cliente é o Adaptive Pricing, ligado no
 * dashboard — o cliente paga em moeda local, nós recebemos em real. O crédito
 * na carteira é SEMPRE `Pagamento.centavos` (o valor em BRL que criamos), e
 * nunca um valor vindo do evento, que pode estar em outra moeda.
 *
 * Idempotência: a Stripe reentrega eventos e pode entregar o mesmo evento em
 * paralelo. Cada handler é idempotente por si (updates condicionais dentro
 * de transação); `EventoStripe` é só o atalho para não reprocessar.
 */

let cliente: Stripe | null = null;

export function stripe(): Stripe {
  const chave = process.env.STRIPE_SECRET_KEY;
  if (!chave) {
    throw new Error("STRIPE_SECRET_KEY não configurada — recarga indisponível.");
  }
  cliente ??= new Stripe(chave);
  return cliente;
}

export function stripeConfigurada(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

/** Erro com mensagem já pronta para o cliente (limites de recarga etc.). */
export class ErroRecarga extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroRecarga";
  }
}

/**
 * Confere os limites de recarga (por transação e por dia, mais baixo para
 * conta nova). Retorna a mensagem para o cliente ou null se pode recarregar.
 */
export async function conferirLimitesRecarga(
  usuarioId: string,
  centavos: number,
): Promise<string | null> {
  const [minimo, maximo, limiteDia, limiteDiaNova, diasNova, usuario] = await Promise.all([
    lerConfigNumero(CHAVES_CONFIG.recargaMinimaCentavos),
    lerConfigNumero(CHAVES_CONFIG.recargaMaximaCentavos),
    lerConfigNumero(CHAVES_CONFIG.limiteRecargaDiaCentavos),
    lerConfigNumero(CHAVES_CONFIG.limiteRecargaDiaContaNovaCentavos),
    lerConfigNumero(CHAVES_CONFIG.diasContaNova),
    prisma.usuario.findUnique({ where: { id: usuarioId }, select: { criadoEm: true } }),
  ]);
  if (!usuario) return "Conta não encontrada.";
  if (!Number.isInteger(centavos) || centavos <= 0) return "Valor inválido.";
  if (centavos < minimo) return `A recarga mínima é ${formatarCentavos(minimo)}.`;
  if (maximo > 0 && centavos > maximo) return `A recarga máxima é ${formatarCentavos(maximo)}.`;

  const contaNova = Date.now() - usuario.criadoEm.getTime() < diasNova * 86_400_000;
  const teto = contaNova ? limiteDiaNova : limiteDia;
  if (teto > 0) {
    const hoje = await prisma.pagamento.aggregate({
      where: { usuarioId, status: "PAGO", pagoEm: { gte: inicioDoDia() } },
      _sum: { centavos: true },
    });
    const ja = hoje._sum.centavos ?? 0;
    if (ja + centavos > teto) {
      const resta = Math.max(0, teto - ja);
      return contaNova
        ? `Contas novas podem recarregar até ${formatarCentavos(teto)} por dia. Hoje ainda dá para recarregar ${formatarCentavos(resta)}.`
        : `O limite diário de recarga é ${formatarCentavos(teto)}. Hoje ainda dá para recarregar ${formatarCentavos(resta)}.`;
    }
  }

  // Muitas sessões abertas ao mesmo tempo: sinal de teste de cartão.
  const pendentes = await prisma.pagamento.count({
    where: { usuarioId, status: "PENDENTE", criadoEm: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (pendentes >= 5) {
    return "Você tem várias recargas em aberto. Conclua uma delas ou aguarde alguns minutos.";
  }
  return null;
}

export async function criarSessaoRecarga({
  usuarioId,
  email,
  centavos,
  nomeLoja,
}: {
  usuarioId: string;
  email: string;
  centavos: number;
  nomeLoja: string;
}): Promise<{ url: string; pagamentoId: string }> {
  const problema = await conferirLimitesRecarga(usuarioId, centavos);
  if (problema) throw new ErroRecarga(problema);

  let sessao: Stripe.Checkout.Session;
  try {
    sessao = await stripe().checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      // Liga o pagamento ao usuário dos dois lados: `client_reference_id`
      // aparece no dashboard e a metadata é o que o webhook lê.
      client_reference_id: usuarioId,
      metadata: { usuarioId, tipo: "recarga" },
      payment_intent_data: {
        metadata: { usuarioId, tipo: "recarga" },
        description: `Créditos ${nomeLoja}`,
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "brl",
            unit_amount: centavos,
            product_data: {
              name: `Créditos ${nomeLoja}`,
              description: "Saldo para receber SMS de verificação",
            },
          },
        },
      ],
      success_url: `${appUrl()}/app/carteira?recarga=ok&sessao={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl()}/app/carteira?recarga=cancelada`,
      // A Stripe exige no mínimo 30 minutos; 35 dá folga para a latência.
      expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
    });
  } catch (erro) {
    log.error("stripe.sessao_falhou", { usuarioId, centavos, erro });
    throw new ErroRecarga(
      "Não foi possível iniciar o pagamento agora. Tente de novo em instantes.",
    );
  }

  if (!sessao.url) throw new ErroRecarga("Não foi possível iniciar o pagamento agora.");

  const pagamento = await prisma.pagamento.create({
    data: {
      usuarioId,
      stripeSessionId: sessao.id,
      centavos,
      status: "PENDENTE",
    },
  });

  log.info("stripe.sessao_criada", { usuarioId, pagamentoId: pagamento.id, centavos });
  return { url: sessao.url, pagamentoId: pagamento.id };
}

/**
 * Processa um evento do webhook. Retorna o que foi feito, para o log.
 */
export async function processarEvento(evento: Stripe.Event): Promise<string> {
  const jaVisto = await prisma.eventoStripe.findUnique({ where: { id: evento.id } });
  if (jaVisto) return `ignorado (já processado): ${evento.type}`;

  if (
    process.env.NODE_ENV === "production" &&
    process.env.STRIPE_MODO !== "teste" &&
    evento.livemode === false
  ) {
    log.warn("stripe.evento_teste_em_producao", { id: evento.id, tipo: evento.type });
    return "ignorado (evento de teste em produção)";
  }

  let resultado: string;

  switch (evento.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      resultado = await creditarRecarga(evento.data.object);
      break;
    case "checkout.session.async_payment_failed": {
      const sessao = evento.data.object;
      const { count } = await prisma.pagamento.updateMany({
        where: { stripeSessionId: sessao.id, status: "PENDENTE" },
        data: { status: "FALHOU" },
      });
      if (count === 1) {
        const pag = await prisma.pagamento.findUnique({ where: { stripeSessionId: sessao.id } });
        if (pag) {
          void enviarPagamentoFalhou({
            usuarioId: pag.usuarioId,
            centavos: pag.centavos,
            metodo: sessao.payment_method_types?.includes("pix") ? "pix" : (pag.metodo ?? sessao.payment_method_types?.[0]),
            pagamentoId: pag.id,
          });
        }
      }
      resultado = `pagamento assíncrono falhou: ${sessao.id}`;
      break;
    }
    case "checkout.session.expired": {
      const sessao = evento.data.object;
      const { count } = await prisma.pagamento.updateMany({
        where: { stripeSessionId: sessao.id, status: "PENDENTE" },
        data: { status: "EXPIRADO" },
      });
      if (count === 1) {
        const pag = await prisma.pagamento.findUnique({ where: { stripeSessionId: sessao.id } });
        if (pag) void enviarCheckoutAbandonado({ usuarioId: pag.usuarioId, centavos: pag.centavos, criadoEm: pag.criadoEm });
      }
      resultado = `pagamento expirado: ${sessao.id}`;
      break;
    }
    case "charge.refunded":
      resultado = await registrarReembolso(evento.data.object);
      break;
    case "charge.dispute.created":
      resultado = await registrarDisputa(evento.data.object);
      break;
    case "charge.dispute.closed":
    case "charge.dispute.updated":
      resultado = await atualizarDisputa(evento.data.object);
      break;
    default:
      resultado = `sem tratamento: ${evento.type}`;
  }

  // skipDuplicates: duas entregas simultâneas chegam aqui sem erro — o que
  // impede o crédito em dobro são os updates condicionais dos handlers.
  await prisma.eventoStripe.createMany({
    data: [{ id: evento.id, tipo: evento.type }],
    skipDuplicates: true,
  });
  return resultado;
}

async function creditarRecarga(sessao: Stripe.Checkout.Session): Promise<string> {
  // `payment_status` decide: a sessão pode completar com o pagamento ainda
  // pendente (meios assíncronos). Nesse caso o crédito vem depois, no
  // `checkout.session.async_payment_succeeded`.
  if (sessao.payment_status !== "paid" && sessao.payment_status !== "no_payment_required") {
    return `sessão completa aguardando pagamento (${sessao.payment_status}): ${sessao.id}`;
  }

  const pagamento = await prisma.pagamento.findUnique({
    where: { stripeSessionId: sessao.id },
  });
  if (!pagamento) {
    log.error("stripe.sessao_desconhecida", { sessao: sessao.id });
    return `sessão desconhecida: ${sessao.id}`;
  }

  if (sessao.currency && sessao.currency.toLowerCase() !== "brl") {
    // Não deveria acontecer (a sessão é criada em BRL). O crédito continua
    // sendo o valor em BRL que criamos; o alerta é para investigar.
    void alertar("aviso", "Sessão da Stripe em moeda diferente de BRL", {
      sessao: sessao.id,
      moeda: sessao.currency,
      valor: sessao.amount_total,
    });
  } else if (sessao.amount_total !== null && sessao.amount_total !== pagamento.centavos) {
    void alertar("aviso", "Valor pago diferente do valor da recarga", {
      sessao: sessao.id,
      esperado: pagamento.centavos,
      recebido: sessao.amount_total,
    });
  }

  const presentment = (
    sessao as Stripe.Checkout.Session & {
      presentment_details?: { presentment_amount?: number; presentment_currency?: string };
    }
  ).presentment_details;

  const creditado = await prisma.$transaction(async (tx) => {
    // A trava: só um processamento vira PAGO, mesmo com entregas paralelas.
    const marcados = await tx.pagamento.updateMany({
      where: { id: pagamento.id, status: { in: ["PENDENTE", "EXPIRADO", "FALHOU"] } },
      data: {
        status: "PAGO",
        pagoEm: new Date(),
        stripePaymentIntentId:
          typeof sessao.payment_intent === "string" ? sessao.payment_intent : null,
        moedaApresentada: presentment?.presentment_currency ?? null,
        valorApresentado: presentment?.presentment_amount ?? null,
      },
    });
    if (marcados.count === 0) return false;

    await creditar(
      {
        usuarioId: pagamento.usuarioId,
        tipo: "RECARGA",
        centavos: pagamento.centavos,
        descricao: "Recarga de saldo",
        pagamentoId: pagamento.id,
      },
      tx,
    );
    return true;
  });

  if (!creditado) return `já creditado: ${sessao.id}`;

  log.info("stripe.recarga_creditada", {
    usuarioId: pagamento.usuarioId,
    pagamentoId: pagamento.id,
    centavos: pagamento.centavos,
  });

  const metodo = await completarDetalhesPagamento(pagamento.id, sessao);
  void enviarReciboRecarga({
    usuarioId: pagamento.usuarioId,
    centavos: pagamento.centavos,
    metodo: metodo ?? undefined,
    pagamentoId: pagamento.id,
  }).catch((erro) => log.warn("email.recibo_falhou", { erro }));

  void (async () => {
    const u = await prisma.usuario.findUnique({ where: { id: pagamento.usuarioId }, select: { saldoCentavos: true } });
    await emitirEvento(pagamento.usuarioId, "carteira.recarga_confirmada", {
      valor_centavos: pagamento.centavos,
      saldo_centavos: u?.saldoCentavos ?? null,
      moeda: "BRL",
    });
  })().catch(() => undefined);

  return `creditado ${pagamento.centavos} centavos para ${pagamento.usuarioId}`;
}

/** Método de pagamento e taxa da Stripe, para as métricas. Nunca lança. */
async function completarDetalhesPagamento(
  pagamentoId: string,
  sessao: Stripe.Checkout.Session,
): Promise<string | null> {
  const intentId = typeof sessao.payment_intent === "string" ? sessao.payment_intent : null;
  if (!intentId) return null;
  try {
    const intent = await stripe().paymentIntents.retrieve(intentId, {
      expand: ["latest_charge.balance_transaction"],
    });
    const cobranca =
      intent.latest_charge && typeof intent.latest_charge === "object"
        ? (intent.latest_charge as Stripe.Charge)
        : null;
    const metodo =
      cobranca?.payment_method_details?.type ?? intent.payment_method_types?.[0] ?? null;
    const transacao =
      cobranca?.balance_transaction && typeof cobranca.balance_transaction === "object"
        ? (cobranca.balance_transaction as Stripe.BalanceTransaction)
        : null;
    const taxa = transacao && transacao.currency === "brl" ? transacao.fee : null;
    await prisma.pagamento.update({
      where: { id: pagamentoId },
      data: { metodo, taxaCentavos: taxa },
    });
    return metodo;
  } catch (erro) {
    log.warn("stripe.detalhes_falhou", { pagamentoId, erro });
    return null;
  }
}

/**
 * Reembolso (total ou parcial) feito no dashboard da Stripe. Debita da
 * carteira o que ainda houver de saldo, até o valor reembolsado; o que não
 * couber (cliente já gastou) vira alerta para o admin decidir.
 */
async function registrarReembolso(cobranca: Stripe.Charge): Promise<string> {
  const intent = typeof cobranca.payment_intent === "string" ? cobranca.payment_intent : null;
  if (!intent) return "reembolso sem payment_intent";

  const pagamento = await prisma.pagamento.findUnique({
    where: { stripePaymentIntentId: intent },
  });
  if (!pagamento) return `reembolso de pagamento desconhecido: ${intent}`;

  // `amount_refunded` é o acumulado, na moeda da cobrança (BRL).
  const totalReembolsado = Math.min(cobranca.amount_refunded, pagamento.centavos);
  const anterior = pagamento.reembolsadoCentavos;
  const delta = totalReembolsado - anterior;
  if (delta <= 0) return `reembolso já registrado: ${intent}`;

  const resultado = await prisma.$transaction(async (tx) => {
    const marcados = await tx.pagamento.updateMany({
      where: { id: pagamento.id, reembolsadoCentavos: anterior },
      data: {
        reembolsadoCentavos: totalReembolsado,
        ...(totalReembolsado >= pagamento.centavos ? { status: "REEMBOLSADO" as const } : {}),
      },
    });
    if (marcados.count === 0) return null;

    const usuario = await tx.usuario.findUniqueOrThrow({
      where: { id: pagamento.usuarioId },
      select: { saldoCentavos: true },
    });
    const debitavel = Math.min(delta, Math.max(0, usuario.saldoCentavos));
    if (debitavel > 0) {
      await debitar(
        {
          usuarioId: pagamento.usuarioId,
          tipo: "AJUSTE",
          centavos: debitavel,
          descricao: "Recarga reembolsada",
          pagamentoId: pagamento.id,
        },
        tx,
      );
    }
    return { debitado: debitavel, descoberto: delta - debitavel };
  });

  if (!resultado) return `reembolso processado em paralelo: ${intent}`;

  void enviarReembolso({
    usuarioId: pagamento.usuarioId,
    centavos: delta,
    debitadoCentavos: resultado.debitado,
    total: totalReembolsado >= pagamento.centavos,
    idempotencia: `reembolso:${pagamento.id}:${totalReembolsado}`,
  });

  if (resultado.descoberto > 0) {
    void alertar("aviso", "Reembolso maior que o saldo do cliente", {
      usuarioId: pagamento.usuarioId,
      pagamentoId: pagamento.id,
      reembolsado: formatarCentavos(delta),
      debitado: formatarCentavos(resultado.debitado),
      descoberto: formatarCentavos(resultado.descoberto),
    });
  }
  return `reembolso de ${delta} registrado (${resultado.debitado} debitado da carteira)`;
}

/**
 * Chargeback: suspende a conta na hora, congela o saldo (debita até o valor
 * disputado) e avisa o operador. Disputas em excesso derrubam a conta Stripe.
 */
async function registrarDisputa(disputa: Stripe.Dispute): Promise<string> {
  const intent = typeof disputa.payment_intent === "string" ? disputa.payment_intent : null;
  const pagamento = intent
    ? await prisma.pagamento.findUnique({ where: { stripePaymentIntentId: intent } })
    : null;

  if (!pagamento) {
    void alertar("critico", "Chargeback em pagamento não identificado", {
      disputa: disputa.id,
      valor: formatarCentavos(disputa.amount),
    });
    return `disputa sem pagamento local: ${disputa.id}`;
  }

  const resultado = await prisma.$transaction(async (tx) => {
    const marcados = await tx.pagamento.updateMany({
      where: { id: pagamento.id, disputaEm: null },
      data: { disputaEm: new Date(), disputaStatus: disputa.status },
    });
    if (marcados.count === 0) return null;

    await tx.usuario.update({
      where: { id: pagamento.usuarioId },
      data: {
        bloqueadoEm: new Date(),
        motivoBloqueio:
          "Conta suspensa por contestação de pagamento. Fale com o suporte para regularizar.",
        sessaoVersao: { increment: 1 },
      },
    });

    const usuario = await tx.usuario.findUniqueOrThrow({
      where: { id: pagamento.usuarioId },
      select: { saldoCentavos: true },
    });
    const congelar = Math.min(disputa.amount, Math.max(0, usuario.saldoCentavos));
    if (congelar > 0) {
      try {
        await debitar(
          {
            usuarioId: pagamento.usuarioId,
            tipo: "AJUSTE",
            centavos: congelar,
            descricao: "Saldo retido por contestação de pagamento",
            pagamentoId: pagamento.id,
          },
          tx,
        );
      } catch (erro) {
        if (!(erro instanceof SaldoInsuficiente)) throw erro;
      }
    }
    return { congelado: congelar };
  });

  if (!resultado) return `disputa já registrada: ${disputa.id}`;

  void alertar(
    "critico",
    "Chargeback recebido — conta suspensa",
    {
      usuarioId: pagamento.usuarioId,
      pagamentoId: pagamento.id,
      valor: formatarCentavos(disputa.amount),
      motivo: disputa.reason,
      saldoRetido: formatarCentavos(resultado.congelado),
    },
    // O e-mail da equipe sai pelo modelo específico de disputa, abaixo.
    { forcar: true, semEmail: true },
  );
  void enviarContaSuspensa({ usuarioId: pagamento.usuarioId });
  void enviarDisputaAdmin({
    usuarioId: pagamento.usuarioId,
    centavos: disputa.amount,
    motivo: disputa.reason ?? null,
    disputaId: disputa.id,
  });
  return `disputa registrada: ${disputa.id}`;
}

async function atualizarDisputa(disputa: Stripe.Dispute): Promise<string> {
  const intent = typeof disputa.payment_intent === "string" ? disputa.payment_intent : null;
  if (!intent) return `disputa sem payment_intent: ${disputa.id}`;
  const r = await prisma.pagamento.updateMany({
    where: { stripePaymentIntentId: intent },
    data: { disputaStatus: disputa.status },
  });
  if (disputa.status === "won" || disputa.status === "lost") {
    void alertar("info", `Disputa encerrada: ${disputa.status === "won" ? "ganha" : "perdida"}`, {
      disputa: disputa.id,
      valor: formatarCentavos(disputa.amount),
    });
  }
  return r.count > 0 ? `disputa atualizada: ${disputa.status}` : `disputa desconhecida: ${disputa.id}`;
}

/**
 * A taxa da Stripe só existe quando a transação de saldo sai de "pending" —
 * no momento do webhook ela costuma ainda não estar disponível. O cron chama
 * isto e completa as taxas que ficaram em branco (até 20 por rodada).
 */
export async function completarTaxasPendentes(): Promise<number> {
  if (!stripeConfigurada()) return 0;
  const pendentes = await prisma.pagamento.findMany({
    where: {
      status: { in: ["PAGO", "REEMBOLSADO"] },
      taxaCentavos: null,
      stripePaymentIntentId: { not: null },
      pagoEm: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    },
    select: { id: true, stripePaymentIntentId: true },
    orderBy: { pagoEm: "desc" },
    take: 20,
  });
  let completadas = 0;
  for (const p of pendentes) {
    try {
      const intent = await stripe().paymentIntents.retrieve(p.stripePaymentIntentId!, {
        expand: ["latest_charge.balance_transaction"],
      });
      const cobranca = intent.latest_charge && typeof intent.latest_charge === "object" ? (intent.latest_charge as Stripe.Charge) : null;
      const transacao =
        cobranca?.balance_transaction && typeof cobranca.balance_transaction === "object"
          ? (cobranca.balance_transaction as Stripe.BalanceTransaction)
          : null;
      if (transacao && transacao.currency === "brl") {
        await prisma.pagamento.update({
          where: { id: p.id },
          data: { taxaCentavos: transacao.fee, metodo: cobranca?.payment_method_details?.type ?? undefined },
        });
        completadas++;
      }
    } catch (erro) {
      log.warn("stripe.taxa_pendente_falhou", { pagamentoId: p.id, erro });
    }
  }
  return completadas;
}
