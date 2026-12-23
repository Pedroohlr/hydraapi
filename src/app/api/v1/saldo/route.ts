import { LIMITES_API, MOEDA, comApiPublica, respostaOk } from "@/lib/api-publica";
import { SALDO_TESTE_CENTAVOS } from "@/lib/sandbox";

/** GET /api/v1/saldo — saldo atual da carteira, em centavos (fixo no sandbox). */
export async function GET(req: Request) {
  return comApiPublica(req, LIMITES_API.saldo, async ({ usuario, teste }) =>
    respostaOk(
      teste
        ? { saldo_centavos: SALDO_TESTE_CENTAVOS, moeda: MOEDA, modo: "teste" }
        : { saldo_centavos: usuario.saldoCentavos, moeda: MOEDA },
    ),
  );
}
