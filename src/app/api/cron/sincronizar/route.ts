import { prisma } from "@/lib/prisma";
import { sincronizar } from "@/lib/pedidos";

/**
 * Rede de segurança do estorno. O polling da tela só roda com o cliente
 * olhando; se ele fecha a aba e o SMS não chega, é este cron que devolve o
 * dinheiro. Deve rodar a cada 1–2 minutos.
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  const enviado =
    req.headers.get("authorization")?.replace("Bearer ", "") ??
    new URL(req.url).searchParams.get("secret");

  if (!segredo || enviado !== segredo) {
    return Response.json({ erro: "Não autorizado." }, { status: 401 });
  }

  const pendentes = await prisma.pedido.findMany({
    where: { status: { in: ["AGUARDANDO", "RECEBIDO"] }, meusmsId: { not: null } },
    orderBy: { sincronizadoEm: "asc" },
    take: 50,
  });

  let sincronizados = 0;
  let estornados = 0;
  const falhas: string[] = [];

  for (const pedido of pendentes) {
    try {
      const antes = pedido.estornadoEm;
      const depois = await sincronizar(pedido);
      sincronizados++;
      if (!antes && depois.estornadoEm) estornados++;
    } catch (erro) {
      falhas.push(`${pedido.id}: ${erro instanceof Error ? erro.message : "erro"}`);
    }
  }

  // Pedidos presos em CRIANDO: a compra morreu entre o débito e a resposta do
  // fornecedor. Depois de 5 minutos é seguro devolver o valor.
  const presos = await prisma.pedido.findMany({
    where: {
      status: "CRIANDO",
      estornadoEm: null,
      criadoEm: { lt: new Date(Date.now() - 5 * 60 * 1000) },
    },
    take: 50,
  });

  const { estornar } = await import("@/lib/pedidos");
  for (const pedido of presos) {
    if (await estornar(pedido.id, "Compra não foi concluída — valor devolvido")) {
      estornados++;
    }
  }

  return Response.json({
    ok: true,
    verificados: pendentes.length,
    sincronizados,
    estornados,
    presosLiberados: presos.length,
    falhas,
  });
}
