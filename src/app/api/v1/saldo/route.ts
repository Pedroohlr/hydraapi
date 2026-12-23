import { LIMITES_API, MOEDA, comApiPublica, respostaOk } from "@/lib/api-publica";

/** GET /api/v1/saldo — saldo atual da carteira, em centavos. */
export async function GET(req: Request) {
  return comApiPublica(req, LIMITES_API.saldo, async ({ usuario }) =>
    respostaOk({ saldo_centavos: usuario.saldoCentavos, moeda: MOEDA }),
  );
}
