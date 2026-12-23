import "server-only";
import Stripe from "stripe";
import { prisma } from "./prisma";
import { creditar } from "./carteira";

/**
 * Recarga de carteira via Stripe Checkout hospedado.
 *
 * Por que Checkout Session e não Payment Links: o valor da recarga é
 * escolhido pelo cliente, então o preço é criado na hora com `price_data`.
 * O Stripe Link (carteira de 1 clique) já aparece na página sem integração.
 *
 * Moeda: cobramos sempre em BRL, que é a nossa moeda de recebimento. Quem
 * mostra o preço na moeda local do cliente é o Adaptive Pricing, ligado no
 * dashboard — o cliente paga em moeda local, nós recebemos em real e não
 * assumimos risco de câmbio (nosso custo no meusms também é em real).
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
  return process.env.APP_URL || "http://localhost:3000";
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
  const sessao = await stripe().checkout.sessions.create({
    mode: "payment",
    customer_email: email,
    // Liga o pagamento ao usuário dos dois lados: `client_reference_id`
    // aparece no dashboard e a metadata é o que o webhook lê.
    client_reference_id: usuarioId,
    metadata: { usuarioId, tipo: "recarga" },
    payment_intent_data: {
      metadata: { usuarioId, tipo: "recarga" },
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: centavos,
          product_data: {
            name: `Créditos ${nomeLoja}`,
            description: "Saldo para comprar números e receber SMS",
          },
        },
      },
    ],
    success_url: `${appUrl()}/app/carteira?recarga=ok`,
    cancel_url: `${appUrl()}/app/carteira?recarga=cancelada`,
    // 30 min é tempo de sobra para um Pix e evita sessão pendurada.
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
  });

  if (!sessao.url) throw new Error("A Stripe não devolveu a URL do checkout.");

  const pagamento = await prisma.pagamento.create({
    data: {
      usuarioId,
      stripeSessionId: sessao.id,
      centavos,
      status: "PENDENTE",
    },
  });

  return { url: sessao.url, pagamentoId: pagamento.id };
}

/**
 * Processa um evento do webhook. Idempotente por `EventoStripe`: a Stripe
 * reentrega eventos, e creditar a mesma recarga duas vezes é prejuízo direto.
 *
 * Retorna o que foi feito, para o handler registrar no log.
 */
export async function processarEvento(evento: Stripe.Event): Promise<string> {
  const jaVisto = await prisma.eventoStripe.findUnique({ where: { id: evento.id } });
  if (jaVisto) return `ignorado (já processado): ${evento.type}`;

  let resultado: string;

  switch (evento.type) {
    case "checkout.session.completed": {
      resultado = await creditarRecarga(evento.data.object);
      break;
    }
    case "checkout.session.expired": {
      const sessao = evento.data.object;
      await prisma.pagamento.updateMany({
        where: { stripeSessionId: sessao.id, status: "PENDENTE" },
        data: { status: "EXPIRADO" },
      });
      resultado = `pagamento expirado: ${sessao.id}`;
      break;
    }
    case "charge.refunded": {
      resultado = await registrarReembolso(evento.data.object);
      break;
    }
    default:
      resultado = `sem tratamento: ${evento.type}`;
  }

  await prisma.eventoStripe.create({ data: { id: evento.id, tipo: evento.type } });
  return resultado;
}

async function creditarRecarga(sessao: Stripe.Checkout.Session): Promise<string> {
  // `payment_status` é o que decide: a sessão pode completar com pagamento
  // ainda pendente (boleto/Pix assíncrono).
  if (sessao.payment_status !== "paid") {
    return `sessão completa mas não paga (${sessao.payment_status}): ${sessao.id}`;
  }

  const pagamento = await prisma.pagamento.findUnique({
    where: { stripeSessionId: sessao.id },
  });
  if (!pagamento) return `sessão desconhecida: ${sessao.id}`;
  if (pagamento.status === "PAGO") return `já creditado: ${sessao.id}`;

  // O valor creditado é o nosso (BRL). `presentment_details` guarda o que o
  // cliente viu na moeda dele, só para suporte.
  const presentment = (
    sessao as Stripe.Checkout.Session & {
      presentment_details?: { presentment_amount?: number; presentment_currency?: string };
    }
  ).presentment_details;

  const centavos = sessao.amount_total ?? pagamento.centavos;

  await prisma.$transaction(async (tx) => {
    await tx.pagamento.update({
      where: { id: pagamento.id },
      data: {
        status: "PAGO",
        pagoEm: new Date(),
        centavos,
        stripePaymentIntentId:
          typeof sessao.payment_intent === "string" ? sessao.payment_intent : null,
        moedaApresentada: presentment?.presentment_currency ?? null,
        valorApresentado: presentment?.presentment_amount ?? null,
      },
    });

    await creditar(
      {
        usuarioId: pagamento.usuarioId,
        tipo: "RECARGA",
        centavos,
        descricao: "Recarga via Stripe",
        pagamentoId: pagamento.id,
      },
      tx,
    );
  });

  return `creditado ${centavos} centavos para ${pagamento.usuarioId}`;
}

/**
 * Reembolso na Stripe não devolve crédito automaticamente: marcamos o
 * pagamento e deixamos o ajuste da carteira para o admin, porque o cliente
 * pode já ter gastado o saldo e um débito automático deixaria o saldo
 * negativo.
 */
async function registrarReembolso(cobranca: Stripe.Charge): Promise<string> {
  const intent = typeof cobranca.payment_intent === "string" ? cobranca.payment_intent : null;
  if (!intent) return "reembolso sem payment_intent";

  const atualizados = await prisma.pagamento.updateMany({
    where: { stripePaymentIntentId: intent },
    data: { status: "REEMBOLSADO" },
  });

  return atualizados.count > 0
    ? `pagamento marcado como reembolsado: ${intent} (ajuste da carteira é manual)`
    : `reembolso de pagamento desconhecido: ${intent}`;
}
