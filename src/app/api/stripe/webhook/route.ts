import { processarEvento, stripe } from "@/lib/stripe";

/**
 * Webhook da Stripe. É a única fonte de crédito na carteira: a página de
 * sucesso não credita nada, porque o cliente pode fechar o browser antes de
 * voltar — e porque uma URL de retorno é falsificável.
 */
export async function POST(req: Request) {
  const assinatura = req.headers.get("stripe-signature");
  const segredo = process.env.STRIPE_WEBHOOK_SECRET;

  if (!assinatura || !segredo) {
    return Response.json({ erro: "Webhook não configurado." }, { status: 400 });
  }

  // Corpo cru: qualquer parse antes da verificação invalida a assinatura.
  const corpo = await req.text();

  let evento;
  try {
    evento = stripe().webhooks.constructEvent(corpo, assinatura, segredo);
  } catch (erro) {
    return Response.json(
      { erro: `Assinatura inválida: ${erro instanceof Error ? erro.message : "erro"}` },
      { status: 400 },
    );
  }

  try {
    const resultado = await processarEvento(evento);
    return Response.json({ ok: true, resultado });
  } catch (erro) {
    // 500 faz a Stripe tentar de novo — o que é o certo aqui, já que
    // processarEvento é idempotente.
    console.error("[stripe webhook]", evento.type, erro);
    return Response.json(
      { erro: erro instanceof Error ? erro.message : "Falha ao processar." },
      { status: 500 },
    );
  }
}
