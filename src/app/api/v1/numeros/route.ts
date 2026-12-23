import { z } from "zod";
import { comApiPublica } from "@/lib/api-publica";
import { comprarNumero } from "@/lib/pedidos";
import { ehServidor } from "@/lib/dominio";

const esquema = z.object({
  produto: z.string().trim().min(1, "Informe o produto."),
  servidor: z.coerce.number().refine(ehServidor, "Servidor inválido."),
  pais: z.string().trim().optional(),
  operadora: z.string().trim().optional(),
  ddd: z.coerce.number().int().min(11).max(99).optional(),
});

/** POST /api/v1/numeros — compra um número. Nunca devolve o custo (margem). */
export async function POST(req: Request) {
  return comApiPublica(req, { max: 30, janelaMs: 60_000 }, async (usuario) => {
    const corpo = await req.json().catch(() => null);
    const parse = esquema.safeParse(corpo);
    if (!parse.success) {
      return Response.json({ ok: false, erro: parse.error.issues[0]!.message }, { status: 422 });
    }

    const resultado = await comprarNumero({ usuarioId: usuario.id, ...parse.data });
    if (!resultado.ok) {
      return Response.json(
        { ok: false, erro: resultado.erro, codigo: resultado.codigo },
        { status: 402 },
      );
    }

    const pedido = resultado.pedido;
    return Response.json(
      {
        ok: true,
        data: {
          id: pedido.id,
          produto: pedido.produto,
          servidor: pedido.servidor,
          telefone: pedido.telefone,
          operadora: pedido.operadora,
          status: pedido.status,
          vendaCentavos: pedido.vendaCentavos,
          expiraEm: pedido.expiraEm,
        },
      },
      { status: 201 },
    );
  });
}
