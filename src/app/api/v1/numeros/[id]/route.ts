import {
  LIMITES_API,
  buscarNumeroDaConta,
  comApiPublica,
  respostaOk,
  serializarNumero,
} from "@/lib/api-publica";
import { log } from "@/lib/log";
import { pedidoEncerrado, sincronizar } from "@/lib/pedidos";
import { buscarTeste, serializarTeste } from "@/lib/sandbox";

/**
 * GET /api/v1/numeros/:id — estado atual do número, com o SMS se já chegou.
 * Pedidos ativos são sincronizados com a rede; se ela estiver instável,
 * devolve o último estado conhecido (veja `atualizado_em`).
 */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/numeros/[id]">) {
  return comApiPublica(req, LIMITES_API.consultarNumero, async ({ usuario, requestId, teste }) => {
    const { id } = await ctx.params;
    if (teste) return respostaOk(serializarTeste(await buscarTeste(usuario.id, id)));
    const pedido = await buscarNumeroDaConta(usuario.id, id);
    if (pedidoEncerrado(pedido.status)) return respostaOk(serializarNumero(pedido));

    let atual = pedido;
    try {
      atual = await sincronizar(pedido, { maxIdadeMs: 3_000 });
    } catch (erro) {
      // O contrato é não lançar; se lançar, o cliente ainda recebe o estado local.
      log.warn("api.numero.sincronizar_falhou", { request_id: requestId, pedido_id: id, erro });
    }
    return respostaOk(serializarNumero(atual));
  });
}
