import { processarEvento, stripe } from "@/lib/stripe";
import { log } from "@/lib/log";
import { alertar } from "@/lib/alertas";

/**
 * Webhook da Stripe. É a única fonte de crédito na carteira: a página de
 * sucesso não credita nada, porque o cliente pode fechar o browser antes de
 * voltar — e porque uma URL de retorno é falsificável.
 */
export async function POST(req: Request) {
  const assinatura = req.headers.get("stripe-signature");
  const segredo = process.env.STRIPE_WEBHOOK_SECRET;

  if (!segredo) {
    log.error("stripe.webhook_sem_segredo");
    return Response.json({ erro: "Webhook não configurado." }, { status: 503 });
  }
  if (!assinatura) {
    return Response.json({ erro: "Assinatura ausente." }, { status: 400 });
  }

  // Corpo cru: qualquer parse antes da verificação invalida a assinatura.
  const corpo = await req.text();

  let evento;
  try {
    evento = stripe().webhooks.constructEvent(corpo, assinatura, segredo);
  } catch (erro) {
    log.warn("stripe.webhook_assinatura_invalida", { erro });
    return Response.json({ erro: "Assinatura inválida." }, { status: 400 });
  }

  try {
    const resultado = await processarEvento(evento);
    log.info("stripe.webhook", { id: evento.id, tipo: evento.type, resultado });
    return Response.json({ ok: true });
  } catch (erro) {
    // 500 faz a Stripe tentar de novo — o certo aqui, já que o processamento
    // é idempotente.
    log.error("stripe.webhook_falhou", { id: evento.id, tipo: evento.type, erro });
    void alertar("critico", "Webhook da Stripe falhando", { tipo: evento.type, id: evento.id }, {
      chave: "stripe:webhook",
    });
    return Response.json({ erro: "Falha ao processar." }, { status: 500 });
  }
}
