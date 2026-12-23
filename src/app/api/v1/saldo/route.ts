import { comApiPublica } from "@/lib/api-publica";
import { formatarCentavos } from "@/lib/precos";

/** GET /api/v1/saldo — saldo atual da carteira. */
export async function GET(req: Request) {
  return comApiPublica(req, { max: 120, janelaMs: 60_000 }, async (usuario) => {
    return Response.json({
      ok: true,
      data: {
        saldoCentavos: usuario.saldoCentavos,
        saldoFormatado: formatarCentavos(usuario.saldoCentavos),
      },
    });
  });
}
