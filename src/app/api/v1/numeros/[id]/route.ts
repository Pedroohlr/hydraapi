import { comApiPublica } from "@/lib/api-publica";
import { prisma } from "@/lib/prisma";
import { sincronizar } from "@/lib/pedidos";
import type { Mensagem } from "@/lib/meusms";

/** GET /api/v1/numeros/:id — sincroniza com o fornecedor e devolve o status. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/numeros/[id]">) {
  return comApiPublica(req, { max: 120, janelaMs: 60_000 }, async (usuario) => {
    const { id } = await ctx.params;

    const pedido = await prisma.pedido.findFirst({
      where: { id, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
    });
    if (!pedido) {
      return Response.json({ ok: false, erro: "Pedido não encontrado." }, { status: 404 });
    }

    const atualizado = await sincronizar(pedido);
    return Response.json({
      ok: true,
      data: {
        id: atualizado.id,
        produto: atualizado.produto,
        telefone: atualizado.telefone,
        status: atualizado.status,
        mensagens: atualizado.mensagens as unknown as Mensagem[],
        recebeuSms: atualizado.recebeuSms,
        estornado: atualizado.estornadoEm !== null,
        expiraEm: atualizado.expiraEm,
      },
    });
  });
}
