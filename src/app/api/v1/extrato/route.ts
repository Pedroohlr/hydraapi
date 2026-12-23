import { z } from "zod";
import type { Prisma, TipoLancamento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  LIMITES_API,
  LIMITE_PAGINA_PADRAO,
  TIPOS_LANCAMENTO,
  comApiPublica,
  decodificarCursor,
  esquemaData,
  esquemaLimitePagina,
  filtroCursor,
  lerQuery,
  paginar,
  respostaOk,
  serializarLancamento,
  validar,
} from "@/lib/api-publica";

const esquema = z
  .object({
    limite: esquemaLimitePagina,
    cursor: z.string().trim().max(500).optional(),
    tipo: z
      .string()
      .trim()
      .toLowerCase()
      .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
      .pipe(
        z.array(
          z.enum(TIPOS_LANCAMENTO, {
            error: `tipo deve ser um ou mais de: ${TIPOS_LANCAMENTO.join(", ")} (separados por vírgula).`,
          }),
        ),
      )
      .optional(),
    desde: esquemaData("desde").optional(),
    ate: esquemaData("ate").optional(),
  })
  .strict();

/**
 * GET /api/v1/extrato — lançamentos da carteira (recargas, compras, estornos,
 * ajustes), do mais recente para o mais antigo, paginados por cursor.
 */
export async function GET(req: Request) {
  return comApiPublica(req, LIMITES_API.extrato, async ({ usuario, teste }) => {
    // O sandbox não movimenta carteira: o extrato é sempre vazio.
    if (teste) {
      return respostaOk([], { paginacao: { limite: LIMITE_PAGINA_PADRAO, tem_mais: false, proximo_cursor: null } });
    }
    const q = validar(esquema, lerQuery(req));
    const cursor = decodificarCursor(q.cursor);

    const where: Prisma.LancamentoWhereInput = {
      usuarioId: usuario.id,
      ...(q.tipo?.length
        ? { tipo: { in: q.tipo.map((t) => t.toUpperCase() as TipoLancamento) } }
        : {}),
      ...(q.desde || q.ate
        ? { criadoEm: { ...(q.desde ? { gte: q.desde } : {}), ...(q.ate ? { lt: q.ate } : {}) } }
        : {}),
      AND: [filtroCursor(cursor)],
    };

    const itens = await prisma.lancamento.findMany({
      where,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      take: q.limite + 1,
    });

    const { pagina, paginacao } = paginar(itens, q.limite);
    return respostaOk(pagina.map(serializarLancamento), { paginacao });
  });
}
