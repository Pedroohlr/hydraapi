import { z } from "zod";
import { ErroApi } from "@/lib/erros-api";
import {
  ACOES_NUMERO,
  LIMITES_API,
  buscarNumeroDaConta,
  comApiPublica,
  lerJson,
  respostaOk,
  serializarNumero,
  validar,
} from "@/lib/api-publica";
import { acaoNoPedido } from "@/lib/pedidos";
import { acaoTeste, buscarTeste, serializarTeste } from "@/lib/sandbox";

const esquema = z
  .object({
    acao: z.enum(ACOES_NUMERO, {
      error: `acao deve ser uma de: ${ACOES_NUMERO.join(", ")}.`,
    }),
  })
  .strict();

/**
 * POST /api/v1/numeros/:id/acoes — `finish` (concluir), `cancel` (cancelar e
 * receber o valor de volta se nenhum SMS chegou), `ban` (reportar número com
 * problema) ou `resend` (pedir outro SMS no mesmo número). Liberado mesmo com
 * a conta suspensa: não gera cobrança.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/numeros/[id]/acoes">) {
  return comApiPublica(req, LIMITES_API.acaoNumero, async ({ usuario, teste }) => {
    const { id } = await ctx.params;
    const { acao } = validar(esquema, await lerJson(req));
    if (teste) return respostaOk(serializarTeste(await acaoTeste(await buscarTeste(usuario.id, id), acao)));
    const pedido = await buscarNumeroDaConta(usuario.id, id);

    const resultado = await acaoNoPedido(pedido, acao);
    if (!resultado.ok) {
      throw new ErroApi(
        resultado.codigo === "estado" ? "acao_nao_permitida" : "indisponivel_temporariamente",
        resultado.erro,
      );
    }
    return respostaOk(serializarNumero(resultado.pedido));
  });
}
