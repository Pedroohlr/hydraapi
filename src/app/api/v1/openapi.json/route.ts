import { gerarOpenApi } from "./spec";
import { urlApi, urlBase } from "@/components/marketing/site";

/** GET /api/v1/openapi.json — especificação OpenAPI 3.1 (pública, sem chave). */
export async function GET() {
  return Response.json(gerarOpenApi(urlBase().origin, urlApi()), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
