import { gerarOpenApi } from "./spec";

/** GET /api/v1/openapi.json — especificação OpenAPI 3.1 (pública, sem chave). */
export async function GET(req: Request) {
  const base = (process.env.APP_URL || new URL(req.url).origin).replace(/\/+$/, "");
  return Response.json(gerarOpenApi(base), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
