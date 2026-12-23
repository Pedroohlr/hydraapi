import { z } from "zod";
import { comApiPublica } from "@/lib/api-publica";
import { prisma } from "@/lib/prisma";
import { acaoNoPedido } from "@/lib/pedidos";

const esquema = z.object({
  acao: z.enum(["finish", "cancel", "ban", "resend"]),
});

/** POST /api/v1/numeros/:id/acoes — concluir, cancelar, reportar ou pedir outro SMS. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/numeros/[id]/acoes">) {
  return comApiPublica(req, { max: 60, janelaMs: 60_000 }, async (usuario) => {
    const { id } = await ctx.params;

    const corpo = await req.json().catch(() => null);
    const parse = esquema.safeParse(corpo);
    if (!parse.success) {
      return Response.json(
        { ok: false, erro: "Ação inválida. Use finish, cancel, ban ou resend." },
        { status: 422 },
      );
    }

    const pedido = await prisma.pedido.findFirst({
      where: { id, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
    });
    if (!pedido) {
      return Response.json({ ok: false, erro: "Pedido não encontrado." }, { status: 404 });
    }

    const resultado = await acaoNoPedido(pedido, parse.data.acao);
    if (!resultado.ok) {
      return Response.json({ ok: false, erro: resultado.erro }, { status: 409 });
    }

    return Response.json({
      ok: true,
      data: { id: resultado.pedido.id, status: resultado.pedido.status },
    });
  });
}
