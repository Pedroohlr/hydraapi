import { atualizarPedido } from "@/app/(cliente)/app/actions";
import type { Mensagem } from "@/lib/meusms";

/**
 * Polling da tela de acompanhamento. Sincroniza com o fornecedor, aplica
 * estorno se o pedido morreu sem SMS e devolve só o que a tela precisa —
 * nunca o custo nem o id do fornecedor.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/app/pedidos/[id]">) {
  const { id } = await ctx.params;

  try {
    const pedido = await atualizarPedido(id);
    if (!pedido) {
      return Response.json({ erro: "Pedido não encontrado." }, { status: 404 });
    }

    return Response.json({
      id: pedido.id,
      produto: pedido.produto,
      servidor: pedido.servidor,
      pais: pedido.pais,
      operadora: pedido.operadora,
      telefone: pedido.telefone,
      vendaCentavos: pedido.vendaCentavos,
      status: pedido.status,
      mensagens: pedido.mensagens as unknown as Mensagem[],
      recebeuSms: pedido.recebeuSms,
      estornado: pedido.estornadoEm !== null,
      expiraEm: pedido.expiraEm?.toISOString() ?? null,
      criadoEm: pedido.criadoEm.toISOString(),
    });
  } catch (erro) {
    return Response.json(
      { erro: erro instanceof Error ? erro.message : "Erro inesperado." },
      { status: 502 },
    );
  }
}
