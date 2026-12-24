import { prisma } from "@/lib/prisma";
import { usuarioAtual } from "@/lib/guarda";
import { sincronizar } from "@/lib/pedidos";
import { consumirLimite } from "@/lib/limite-taxa";
import { log } from "@/lib/log";
import type { Mensagem } from "@/lib/meusms";

/**
 * Polling da tela de acompanhamento. Sincroniza com o fornecedor (no máximo
 * a cada 3s por pedido, para não esgotar o limite do fornecedor, que é
 * compartilhado), aplica estorno se o pedido morreu sem SMS e devolve só o
 * que a tela precisa — nunca o custo nem o id do fornecedor.
 *
 * Sem sessão → 401 (a tela redireciona para /entrar). Antes, o redirect do
 * `exigirUsuario` era capturado pelo try/catch e virava 502 "NEXT_REDIRECT".
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/app/pedidos/[id]">) {
  const { id } = await ctx.params;

  const usuario = await usuarioAtual();
  if (!usuario) {
    return Response.json({ erro: "Sessão expirada." }, { status: 401 });
  }

  const limite = await consumirLimite(`polling:${usuario.id}`, 90, 60_000);
  if (limite.excedeu) {
    return Response.json(
      { erro: "Muitas atualizações seguidas. Aguarde alguns segundos." },
      { status: 429, headers: { "Retry-After": String(limite.retryAfter) } },
    );
  }

  try {
    const local = await prisma.pedido.findFirst({
      where: { id, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
    });
    if (!local) {
      return Response.json({ erro: "Pedido não encontrado." }, { status: 404 });
    }

    const pedido = await sincronizar(local, { maxIdadeMs: 3_000 });

    return Response.json(
      {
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
        estornadoEm: pedido.estornadoEm?.toISOString() ?? null,
        motivoEstorno: pedido.motivoEstorno,
        smsRecebidoEm: pedido.smsRecebidoEm?.toISOString() ?? null,
        expiraEm: pedido.expiraEm?.toISOString() ?? null,
        cancelarAutoEm: pedido.cancelarAutoEm?.toISOString() ?? null,
        criadoEm: pedido.criadoEm.toISOString(),
        agora: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (erro) {
    log.error("polling.falhou", { pedidoId: id, usuarioId: usuario.id, erro });
    return Response.json(
      { erro: "Não foi possível atualizar agora. Tentaremos de novo." },
      { status: 503 },
    );
  }
}
