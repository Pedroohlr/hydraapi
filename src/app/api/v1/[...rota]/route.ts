import { corpoErro } from "@/lib/erros-api";
import { gerarRequestId } from "@/lib/api-publica";

/** Qualquer caminho inexistente em /api/v1 responde no envelope padrão. */
function rotaInexistente(req: Request): Response {
  const requestId = gerarRequestId();
  const caminho = new URL(req.url).pathname;
  return Response.json(
    corpoErro(
      "nao_encontrado",
      `Rota inexistente: ${req.method} ${caminho}. Veja a documentação em /docs.`,
      requestId,
    ),
    { status: 404, headers: { "X-Request-Id": requestId, "Cache-Control": "no-store" } },
  );
}

export const GET = rotaInexistente;
export const POST = rotaInexistente;
export const PUT = rotaInexistente;
export const PATCH = rotaInexistente;
export const DELETE = rotaInexistente;
